---
sidebar_position: 1
---

# 아키텍처 개요

Multi-Agent System의 전체 아키텍처와 각 컴포넌트의 역할을 설명합니다.

## 시스템 아키텍처

### 계층 구조

```
┌─────────────────────────────────────────────────────────────┐
│                      Presentation Layer                      │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │                    API Gateway                          │ │
│  └─────────────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────────┤
│                      Agent Layer                             │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐         │
│  │  Research   │  │  Analysis   │  │  Decision   │         │
│  │   Agent     │  │   Agent     │  │   Agent     │         │
│  └─────────────┘  └─────────────┘  └─────────────┘         │
├─────────────────────────────────────────────────────────────┤
│                    Orchestration Layer                       │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │                 Temporal Server                          │ │
│  │      (Workflow Engine + Task Queue + State)             │ │
│  └─────────────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────────┤
│                    Observability Layer                       │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐         │
│  │    OTEL     │  │   Jaeger    │  │ Prometheus  │         │
│  │  Collector  │  │             │  │             │         │
│  └─────────────┘  └─────────────┘  └─────────────┘         │
├─────────────────────────────────────────────────────────────┤
│                    Infrastructure Layer                      │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐         │
│  │   Docker    │  │ Kubernetes  │  │   Redis     │         │
│  └─────────────┘  └─────────────┘  └─────────────┘         │
└─────────────────────────────────────────────────────────────┘
```

## 핵심 컴포넌트

### 1. Agent Service (FastAPI)

각 에이전트는 독립적인 FastAPI 서비스로 구현됩니다:

- **독립성**: 각 에이전트는 자체 도메인 로직을 가짐
- **확장성**: 수평적 확장 가능
- **API 기반**: RESTful API로 통신

```python
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Research Agent")

class TaskRequest(BaseModel):
    task_id: str
    query: str
    context: dict

@app.post("/execute")
async def execute_task(request: TaskRequest):
    # Agent 로직 실행
    result = await process_task(request)
    return {"status": "completed", "result": result}
```

### 2. Orchestration (Temporal)

Temporal은 워크플로우 오케스트레이션을 담당합니다:

- **내결함성**: 워크플로우 상태 자동 저장
- **재시도 로직**: 실패 시 자동 재시도
- **분산 처리**: 여러 워커에서 병렬 처리

### 3. Observability (OpenTelemetry)

분산 트레이싱과 메트릭 수집:

- **Traces**: 요청의 전체 흐름 추적
- **Metrics**: 시스템 성능 지표 수집
- **Logs**: 구조화된 로그 수집

## 데이터 흐름

```mermaid
sequenceDiagram
    participant Client
    participant Gateway
    participant Agent1
    participant Temporal
    participant Agent2
    participant OTEL

    Client->>Gateway: Request
    Gateway->>Agent1: Forward Request
    Agent1->>OTEL: Start Trace
    Agent1->>Temporal: Create Workflow
    Temporal->>Agent2: Execute Activity
    Agent2->>OTEL: Continue Trace
    Agent2-->>Temporal: Result
    Temporal-->>Agent1: Workflow Complete
    Agent1->>OTEL: End Trace
    Agent1-->>Gateway: Response
    Gateway-->>Client: Response
```

## 통신 패턴

### 동기 통신

에이전트 간 직접 HTTP 호출:

```python
import httpx

async def call_analysis_agent(data: dict):
    async with httpx.AsyncClient() as client:
        response = await client.post(
            "http://analysis-agent:8000/analyze",
            json=data
        )
        return response.json()
```

### 비동기 통신

Temporal 워크플로우를 통한 비동기 처리:

```python
from temporalio import workflow, activity

@workflow.defn
class MultiAgentWorkflow:
    @workflow.run
    async def run(self, input_data: dict):
        # 여러 에이전트를 순차적/병렬로 실행
        research_result = await workflow.execute_activity(
            research_activity,
            input_data,
            start_to_close_timeout=timedelta(minutes=5)
        )

        analysis_result = await workflow.execute_activity(
            analysis_activity,
            research_result,
            start_to_close_timeout=timedelta(minutes=5)
        )

        return analysis_result
```

## 확장성 고려사항

### 수평 확장

- 각 에이전트 서비스는 독립적으로 확장 가능
- Kubernetes HPA를 통한 자동 스케일링
- 로드 밸런서를 통한 트래픽 분산

### 고가용성

- Temporal 클러스터 구성
- 데이터베이스 복제
- 멀티 리전 배포

## 보안 고려사항

- mTLS를 통한 서비스 간 통신 암호화
- JWT 기반 인증
- RBAC 기반 권한 관리
