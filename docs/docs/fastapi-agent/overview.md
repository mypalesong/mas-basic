---
sidebar_position: 1
---

# FastAPI Agent 개요

FastAPI를 사용하여 Multi-Agent System의 에이전트 서비스를 구축하는 방법을 설명합니다.

## FastAPI 선택 이유

- **고성능**: ASGI 기반 비동기 처리로 높은 동시성 지원
- **타입 힌트**: Pydantic을 통한 자동 데이터 검증
- **자동 문서화**: OpenAPI/Swagger 자동 생성
- **의존성 주입**: 내장 DI 시스템으로 테스트 용이
- **비동기 지원**: async/await 네이티브 지원

## 프로젝트 구조

```
agent-service/
├── app/
│   ├── __init__.py
│   ├── main.py              # FastAPI 앱 진입점
│   ├── config.py            # 설정 관리
│   ├── api/
│   │   ├── __init__.py
│   │   ├── routes/
│   │   │   ├── __init__.py
│   │   │   ├── health.py    # 헬스체크 엔드포인트
│   │   │   └── agent.py     # 에이전트 엔드포인트
│   │   └── dependencies.py  # 공통 의존성
│   ├── core/
│   │   ├── __init__.py
│   │   ├── agent.py         # 에이전트 코어 로직
│   │   └── exceptions.py    # 커스텀 예외
│   ├── models/
│   │   ├── __init__.py
│   │   ├── requests.py      # 요청 모델
│   │   └── responses.py     # 응답 모델
│   ├── services/
│   │   ├── __init__.py
│   │   └── external.py      # 외부 서비스 연동
│   └── telemetry/
│       ├── __init__.py
│       └── tracing.py       # OpenTelemetry 설정
├── tests/
│   ├── __init__.py
│   ├── conftest.py
│   └── test_agent.py
├── Dockerfile
├── docker-compose.yml
├── requirements.txt
└── pyproject.toml
```

## 기본 설정

### requirements.txt

```txt
fastapi>=0.109.0
uvicorn[standard]>=0.27.0
pydantic>=2.5.0
pydantic-settings>=2.1.0
httpx>=0.26.0
structlog>=24.1.0
opentelemetry-api>=1.22.0
opentelemetry-sdk>=1.22.0
opentelemetry-instrumentation-fastapi>=0.43b0
```

### 설정 관리

```python
# app/config.py
from pydantic_settings import BaseSettings
from functools import lru_cache

class Settings(BaseSettings):
    # 서비스 설정
    service_name: str = "research-agent"
    service_version: str = "1.0.0"
    debug: bool = False

    # 서버 설정
    host: str = "0.0.0.0"
    port: int = 8000

    # 외부 서비스
    temporal_host: str = "localhost:7233"
    otel_endpoint: str = "http://localhost:4317"

    # 보안
    api_key: str = ""

    class Config:
        env_file = ".env"
        env_prefix = "AGENT_"

@lru_cache
def get_settings() -> Settings:
    return Settings()
```

## 기본 앱 구조

### main.py

```python
# app/main.py
from fastapi import FastAPI
from contextlib import asynccontextmanager

from app.config import get_settings
from app.api.routes import health, agent
from app.telemetry.tracing import setup_telemetry

settings = get_settings()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 시작 시 초기화
    setup_telemetry(app)
    yield
    # 종료 시 정리

app = FastAPI(
    title=settings.service_name,
    version=settings.service_version,
    lifespan=lifespan
)

# 라우터 등록
app.include_router(health.router, prefix="/health", tags=["Health"])
app.include_router(agent.router, prefix="/api/v1", tags=["Agent"])
```

## 모델 정의

### 요청/응답 모델

```python
# app/models/requests.py
from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
from enum import Enum

class TaskPriority(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"

class TaskRequest(BaseModel):
    task_id: str = Field(..., description="고유 태스크 ID")
    query: str = Field(..., min_length=1, description="실행할 쿼리")
    context: dict = Field(default_factory=dict, description="추가 컨텍스트")
    priority: TaskPriority = Field(default=TaskPriority.MEDIUM)
    timeout_seconds: int = Field(default=300, ge=1, le=3600)

    class Config:
        json_schema_extra = {
            "example": {
                "task_id": "task-123",
                "query": "분석할 데이터 검색",
                "context": {"source": "web"},
                "priority": "medium",
                "timeout_seconds": 300
            }
        }

# app/models/responses.py
from pydantic import BaseModel
from typing import Optional, Any
from datetime import datetime

class TaskResponse(BaseModel):
    task_id: str
    status: str
    result: Optional[Any] = None
    error: Optional[str] = None
    started_at: datetime
    completed_at: Optional[datetime] = None
    duration_ms: Optional[int] = None

class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    timestamp: datetime
```

## 라우트 구현

### 헬스체크

```python
# app/api/routes/health.py
from fastapi import APIRouter
from datetime import datetime

from app.config import get_settings
from app.models.responses import HealthResponse

router = APIRouter()
settings = get_settings()

@router.get("/", response_model=HealthResponse)
async def health_check():
    return HealthResponse(
        status="healthy",
        service=settings.service_name,
        version=settings.service_version,
        timestamp=datetime.utcnow()
    )

@router.get("/ready")
async def readiness_check():
    # 의존 서비스 연결 확인
    checks = {
        "database": await check_database(),
        "temporal": await check_temporal(),
    }
    all_ready = all(checks.values())
    return {
        "ready": all_ready,
        "checks": checks
    }
```

### 에이전트 엔드포인트

```python
# app/api/routes/agent.py
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from datetime import datetime

from app.models.requests import TaskRequest
from app.models.responses import TaskResponse
from app.core.agent import AgentExecutor
from app.api.dependencies import get_agent_executor

router = APIRouter()

@router.post("/execute", response_model=TaskResponse)
async def execute_task(
    request: TaskRequest,
    executor: AgentExecutor = Depends(get_agent_executor)
):
    started_at = datetime.utcnow()

    try:
        result = await executor.execute(request)
        completed_at = datetime.utcnow()

        return TaskResponse(
            task_id=request.task_id,
            status="completed",
            result=result,
            started_at=started_at,
            completed_at=completed_at,
            duration_ms=int((completed_at - started_at).total_seconds() * 1000)
        )
    except Exception as e:
        return TaskResponse(
            task_id=request.task_id,
            status="failed",
            error=str(e),
            started_at=started_at,
            completed_at=datetime.utcnow()
        )

@router.post("/execute/async")
async def execute_task_async(
    request: TaskRequest,
    background_tasks: BackgroundTasks,
    executor: AgentExecutor = Depends(get_agent_executor)
):
    """비동기 태스크 실행 - 즉시 응답 반환"""
    background_tasks.add_task(executor.execute, request)
    return {
        "task_id": request.task_id,
        "status": "accepted",
        "message": "Task queued for execution"
    }

@router.get("/tasks/{task_id}")
async def get_task_status(task_id: str):
    """태스크 상태 조회"""
    # 상태 저장소에서 조회
    pass
```

## 다음 단계

- [에이전트 구현](./implementation) - 에이전트 코어 로직 구현
- [예외 처리](./error-handling) - 에러 핸들링 전략
