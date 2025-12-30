---
sidebar_position: 2
---

# 설계 원칙

Multi-Agent System을 설계할 때 고려해야 할 핵심 원칙들을 설명합니다.

## SOLID 원칙 적용

### Single Responsibility Principle

각 에이전트는 하나의 명확한 책임만 가집니다:

```python
# 좋은 예: 단일 책임
class ResearchAgent:
    """웹 검색 및 정보 수집만 담당"""
    async def search(self, query: str) -> SearchResult:
        pass

class AnalysisAgent:
    """데이터 분석만 담당"""
    async def analyze(self, data: dict) -> AnalysisResult:
        pass

# 나쁜 예: 여러 책임
class SuperAgent:
    """검색, 분석, 결정 모두 담당 - 피해야 함"""
    async def do_everything(self, query: str):
        pass
```

### Open/Closed Principle

새로운 에이전트 추가 시 기존 코드 수정 없이 확장 가능:

```python
from abc import ABC, abstractmethod

class BaseAgent(ABC):
    @abstractmethod
    async def execute(self, task: Task) -> Result:
        pass

    @abstractmethod
    def get_capabilities(self) -> list[str]:
        pass

class CustomAgent(BaseAgent):
    """새로운 에이전트 추가 - 기존 코드 변경 없음"""
    async def execute(self, task: Task) -> Result:
        # 커스텀 로직
        pass

    def get_capabilities(self) -> list[str]:
        return ["custom_capability"]
```

## 분산 시스템 원칙

### 멱등성 (Idempotency)

동일한 요청을 여러 번 실행해도 결과가 같아야 합니다:

```python
from fastapi import FastAPI, Header

app = FastAPI()

# 요청 중복 방지를 위한 idempotency key 사용
@app.post("/execute")
async def execute_task(
    request: TaskRequest,
    idempotency_key: str = Header(...)
):
    # 이미 처리된 요청인지 확인
    existing_result = await cache.get(idempotency_key)
    if existing_result:
        return existing_result

    # 새 요청 처리
    result = await process_task(request)
    await cache.set(idempotency_key, result, ttl=3600)
    return result
```

### Circuit Breaker 패턴

외부 서비스 장애 시 빠른 실패:

```python
from circuitbreaker import circuit

class ExternalServiceClient:
    @circuit(failure_threshold=5, recovery_timeout=30)
    async def call_external_api(self, data: dict):
        async with httpx.AsyncClient() as client:
            response = await client.post(
                "http://external-service/api",
                json=data,
                timeout=10.0
            )
            return response.json()
```

### Retry with Exponential Backoff

재시도 시 지수적 대기:

```python
import asyncio
from functools import wraps

def retry_with_backoff(max_retries=3, base_delay=1.0):
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            for attempt in range(max_retries):
                try:
                    return await func(*args, **kwargs)
                except Exception as e:
                    if attempt == max_retries - 1:
                        raise
                    delay = base_delay * (2 ** attempt)
                    await asyncio.sleep(delay)
        return wrapper
    return decorator

@retry_with_backoff(max_retries=3, base_delay=1.0)
async def unreliable_operation():
    # 실패할 수 있는 작업
    pass
```

## 에이전트 설계 패턴

### Command Pattern

에이전트 작업을 Command 객체로 캡슐화:

```python
from abc import ABC, abstractmethod
from typing import TypeVar, Generic

T = TypeVar('T')

class Command(ABC, Generic[T]):
    @abstractmethod
    async def execute(self) -> T:
        pass

class SearchCommand(Command[SearchResult]):
    def __init__(self, query: str, agent: ResearchAgent):
        self.query = query
        self.agent = agent

    async def execute(self) -> SearchResult:
        return await self.agent.search(self.query)

class CommandInvoker:
    async def invoke(self, command: Command[T]) -> T:
        # 로깅, 메트릭 수집 등 공통 로직
        result = await command.execute()
        return result
```

### Strategy Pattern

에이전트의 동작을 런타임에 교체:

```python
from abc import ABC, abstractmethod

class SearchStrategy(ABC):
    @abstractmethod
    async def search(self, query: str) -> list[str]:
        pass

class WebSearchStrategy(SearchStrategy):
    async def search(self, query: str) -> list[str]:
        # 웹 검색 구현
        pass

class DatabaseSearchStrategy(SearchStrategy):
    async def search(self, query: str) -> list[str]:
        # 데이터베이스 검색 구현
        pass

class ResearchAgent:
    def __init__(self, strategy: SearchStrategy):
        self.strategy = strategy

    async def research(self, query: str) -> list[str]:
        return await self.strategy.search(query)
```

## 관측성 원칙

### Structured Logging

구조화된 로그로 검색 및 분석 용이:

```python
import structlog

logger = structlog.get_logger()

async def process_task(task_id: str, agent_id: str):
    logger.info(
        "task_started",
        task_id=task_id,
        agent_id=agent_id,
        timestamp=datetime.utcnow().isoformat()
    )

    try:
        result = await execute_task(task_id)
        logger.info(
            "task_completed",
            task_id=task_id,
            agent_id=agent_id,
            duration_ms=result.duration_ms
        )
    except Exception as e:
        logger.error(
            "task_failed",
            task_id=task_id,
            agent_id=agent_id,
            error=str(e),
            exc_info=True
        )
        raise
```

### Correlation ID 전파

분산 시스템에서 요청 추적:

```python
from contextvars import ContextVar
import uuid

correlation_id: ContextVar[str] = ContextVar('correlation_id', default='')

class CorrelationMiddleware:
    async def __call__(self, request, call_next):
        cid = request.headers.get('X-Correlation-ID', str(uuid.uuid4()))
        correlation_id.set(cid)

        response = await call_next(request)
        response.headers['X-Correlation-ID'] = cid
        return response
```

## 테스트 원칙

### 의존성 주입

테스트 용이성을 위한 DI:

```python
from typing import Protocol

class AgentClient(Protocol):
    async def execute(self, task: Task) -> Result:
        ...

class ProductionAgentClient:
    async def execute(self, task: Task) -> Result:
        # 실제 HTTP 호출
        pass

class MockAgentClient:
    async def execute(self, task: Task) -> Result:
        # 테스트용 목 응답
        return Result(status="success", data={})

# 테스트
async def test_workflow():
    mock_client = MockAgentClient()
    workflow = MultiAgentWorkflow(agent_client=mock_client)
    result = await workflow.run(test_input)
    assert result.status == "success"
```
