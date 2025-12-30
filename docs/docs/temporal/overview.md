---
sidebar_position: 1
---

# Temporal 개요

Temporal을 사용하여 Multi-Agent System의 워크플로우를 오케스트레이션하는 방법을 설명합니다.

## Temporal이란?

Temporal은 분산 시스템에서 내결함성 있는 워크플로우를 실행하기 위한 오케스트레이션 플랫폼입니다.

### 핵심 특징

- **내구성**: 워크플로우 상태가 자동으로 저장됨
- **재시도**: 실패 시 자동 재시도 및 복구
- **확장성**: 수천 개의 동시 워크플로우 실행 가능
- **가시성**: 워크플로우 실행 상태 모니터링

### 아키텍처

```
┌─────────────────────────────────────────────────────────────────┐
│                      Temporal Architecture                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  ┌─────────────┐         ┌─────────────────────────┐            │
│  │   Client    │────────►│    Temporal Server      │            │
│  │   (SDK)     │         │                         │            │
│  └─────────────┘         │  ┌─────────────────┐   │            │
│                          │  │   Frontend      │   │            │
│  ┌─────────────┐         │  ├─────────────────┤   │            │
│  │   Worker    │◄───────►│  │   History       │   │            │
│  │  (Agent)    │         │  ├─────────────────┤   │            │
│  └─────────────┘         │  │   Matching      │   │            │
│                          │  └─────────────────┘   │            │
│  ┌─────────────┐         │                         │            │
│  │   Worker    │◄───────►│  ┌─────────────────┐   │            │
│  │  (Agent)    │         │  │   Database      │   │            │
│  └─────────────┘         │  │  (Persistence)  │   │            │
│                          │  └─────────────────┘   │            │
│                          └─────────────────────────┘            │
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

### 핵심 개념

| 개념 | 설명 |
|------|------|
| **Workflow** | 비즈니스 로직을 정의하는 내구성 있는 함수 |
| **Activity** | 워크플로우에서 호출하는 외부 작업 |
| **Worker** | 워크플로우/액티비티를 실행하는 프로세스 |
| **Task Queue** | 워크플로우/액티비티 작업을 분배하는 큐 |

## 설치 및 설정

### 의존성 설치

```bash
pip install temporalio
```

### Temporal 서버 실행 (Docker)

```yaml
# docker-compose.temporal.yml
version: '3.8'

services:
  temporal:
    image: temporalio/auto-setup:latest
    container_name: temporal
    ports:
      - "7233:7233"
    environment:
      - DB=postgresql
      - DB_PORT=5432
      - POSTGRES_USER=temporal
      - POSTGRES_PWD=temporal
      - POSTGRES_SEEDS=postgres
    depends_on:
      - postgres

  temporal-ui:
    image: temporalio/ui:latest
    container_name: temporal-ui
    ports:
      - "8080:8080"
    environment:
      - TEMPORAL_ADDRESS=temporal:7233
    depends_on:
      - temporal

  postgres:
    image: postgres:15
    container_name: temporal-postgres
    environment:
      - POSTGRES_USER=temporal
      - POSTGRES_PASSWORD=temporal
    volumes:
      - temporal_postgres_data:/var/lib/postgresql/data

volumes:
  temporal_postgres_data:
```

### 클라이언트 설정

```python
# app/temporal/client.py
from temporalio.client import Client
from app.config import get_settings

_client: Client = None

async def get_temporal_client() -> Client:
    global _client
    if _client is None:
        settings = get_settings()
        _client = await Client.connect(settings.temporal_host)
    return _client
```

## 기본 워크플로우 정의

```python
# app/temporal/workflows.py
from datetime import timedelta
from temporalio import workflow
from temporalio.common import RetryPolicy

with workflow.unsafe.imports_passed_through():
    from app.temporal.activities import (
        research_activity,
        analysis_activity,
        decision_activity
    )

@workflow.defn
class MultiAgentWorkflow:
    """멀티 에이전트 워크플로우"""

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        workflow.logger.info(f"Starting workflow with input: {input_data}")

        # Step 1: Research Agent 실행
        research_result = await workflow.execute_activity(
            research_activity,
            input_data,
            start_to_close_timeout=timedelta(minutes=5),
            retry_policy=RetryPolicy(
                maximum_attempts=3,
                initial_interval=timedelta(seconds=1),
                maximum_interval=timedelta(seconds=30),
                backoff_coefficient=2.0
            )
        )

        # Step 2: Analysis Agent 실행
        analysis_result = await workflow.execute_activity(
            analysis_activity,
            research_result,
            start_to_close_timeout=timedelta(minutes=5)
        )

        # Step 3: Decision Agent 실행
        final_result = await workflow.execute_activity(
            decision_activity,
            analysis_result,
            start_to_close_timeout=timedelta(minutes=2)
        )

        workflow.logger.info("Workflow completed successfully")
        return final_result
```

## 액티비티 정의

```python
# app/temporal/activities.py
from temporalio import activity
from dataclasses import dataclass
import httpx

@dataclass
class ResearchInput:
    query: str
    sources: list[str]

@dataclass
class ResearchOutput:
    results: list[dict]
    query: str

@activity.defn
async def research_activity(input_data: dict) -> dict:
    """Research Agent 호출 액티비티"""
    activity.logger.info(f"Starting research for: {input_data.get('query')}")

    async with httpx.AsyncClient() as client:
        response = await client.post(
            "http://research-agent:8000/api/v1/execute",
            json=input_data,
            timeout=60.0
        )
        response.raise_for_status()
        return response.json()

@activity.defn
async def analysis_activity(research_result: dict) -> dict:
    """Analysis Agent 호출 액티비티"""
    activity.logger.info("Starting analysis")

    async with httpx.AsyncClient() as client:
        response = await client.post(
            "http://analysis-agent:8000/api/v1/execute",
            json={
                "data": research_result.get("results", []),
                "analysis_type": "summary"
            },
            timeout=120.0
        )
        response.raise_for_status()
        return response.json()

@activity.defn
async def decision_activity(analysis_result: dict) -> dict:
    """Decision Agent 호출 액티비티"""
    activity.logger.info("Making decision based on analysis")

    async with httpx.AsyncClient() as client:
        response = await client.post(
            "http://decision-agent:8000/api/v1/execute",
            json=analysis_result,
            timeout=60.0
        )
        response.raise_for_status()
        return response.json()
```

## Worker 실행

```python
# app/temporal/worker.py
import asyncio
from temporalio.client import Client
from temporalio.worker import Worker

from app.temporal.workflows import MultiAgentWorkflow
from app.temporal.activities import (
    research_activity,
    analysis_activity,
    decision_activity
)
from app.config import get_settings

async def run_worker():
    settings = get_settings()

    client = await Client.connect(settings.temporal_host)

    worker = Worker(
        client,
        task_queue="multi-agent-task-queue",
        workflows=[MultiAgentWorkflow],
        activities=[
            research_activity,
            analysis_activity,
            decision_activity
        ]
    )

    print("Worker started, listening for tasks...")
    await worker.run()

if __name__ == "__main__":
    asyncio.run(run_worker())
```

## 워크플로우 실행

```python
# app/api/routes/workflow.py
from fastapi import APIRouter, HTTPException
from temporalio.client import Client
from app.temporal.client import get_temporal_client
from app.temporal.workflows import MultiAgentWorkflow
import uuid

router = APIRouter()

@router.post("/start")
async def start_workflow(input_data: dict):
    """워크플로우 시작"""
    client = await get_temporal_client()

    workflow_id = f"multi-agent-{uuid.uuid4()}"

    handle = await client.start_workflow(
        MultiAgentWorkflow.run,
        input_data,
        id=workflow_id,
        task_queue="multi-agent-task-queue"
    )

    return {
        "workflow_id": workflow_id,
        "run_id": handle.result_run_id,
        "status": "started"
    }

@router.get("/{workflow_id}/status")
async def get_workflow_status(workflow_id: str):
    """워크플로우 상태 조회"""
    client = await get_temporal_client()

    handle = client.get_workflow_handle(workflow_id)

    try:
        result = await handle.result()
        return {"status": "completed", "result": result}
    except Exception as e:
        description = await handle.describe()
        return {
            "status": description.status.name,
            "workflow_id": workflow_id
        }
```

## 다음 단계

- [고급 패턴](./advanced-patterns) - 병렬 실행, 신호, 쿼리
- [에러 처리](./error-handling) - 재시도 및 보상 로직
