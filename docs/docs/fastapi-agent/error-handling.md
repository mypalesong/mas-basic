---
sidebar_position: 3
---

# 예외 처리

FastAPI 에이전트 서비스에서의 예외 처리 전략을 설명합니다.

## 커스텀 예외 정의

```python
# app/core/exceptions.py
from typing import Optional, Any

class AgentException(Exception):
    """에이전트 기본 예외"""

    def __init__(
        self,
        message: str,
        error_code: str = "AGENT_ERROR",
        details: Optional[dict] = None
    ):
        super().__init__(message)
        self.message = message
        self.error_code = error_code
        self.details = details or {}

class TaskExecutionError(AgentException):
    """태스크 실행 중 발생하는 예외"""

    def __init__(self, task_id: str, message: str, cause: Optional[Exception] = None):
        super().__init__(
            message=message,
            error_code="TASK_EXECUTION_ERROR",
            details={"task_id": task_id, "cause": str(cause) if cause else None}
        )
        self.task_id = task_id
        self.cause = cause

class AgentTimeoutError(AgentException):
    """에이전트 타임아웃 예외"""

    def __init__(self, agent_id: str, timeout_seconds: int):
        super().__init__(
            message=f"Agent {agent_id} timed out after {timeout_seconds} seconds",
            error_code="AGENT_TIMEOUT",
            details={"agent_id": agent_id, "timeout_seconds": timeout_seconds}
        )

class ExternalServiceError(AgentException):
    """외부 서비스 호출 실패"""

    def __init__(self, service_name: str, status_code: int, message: str):
        super().__init__(
            message=f"External service '{service_name}' failed: {message}",
            error_code="EXTERNAL_SERVICE_ERROR",
            details={
                "service_name": service_name,
                "status_code": status_code
            }
        )

class ValidationError(AgentException):
    """입력 검증 실패"""

    def __init__(self, field: str, message: str):
        super().__init__(
            message=f"Validation failed for '{field}': {message}",
            error_code="VALIDATION_ERROR",
            details={"field": field}
        )

class ResourceNotFoundError(AgentException):
    """리소스를 찾을 수 없음"""

    def __init__(self, resource_type: str, resource_id: str):
        super().__init__(
            message=f"{resource_type} with id '{resource_id}' not found",
            error_code="RESOURCE_NOT_FOUND",
            details={"resource_type": resource_type, "resource_id": resource_id}
        )
```

## 글로벌 예외 핸들러

```python
# app/api/exception_handlers.py
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from datetime import datetime
import structlog

from app.core.exceptions import (
    AgentException,
    TaskExecutionError,
    AgentTimeoutError,
    ExternalServiceError,
    ValidationError,
    ResourceNotFoundError
)

logger = structlog.get_logger()

class ErrorResponse(BaseModel):
    error_code: str
    message: str
    details: dict = {}
    timestamp: datetime
    request_id: str

def setup_exception_handlers(app: FastAPI):
    """예외 핸들러 등록"""

    @app.exception_handler(AgentException)
    async def agent_exception_handler(request: Request, exc: AgentException):
        logger.error(
            "agent_exception",
            error_code=exc.error_code,
            message=exc.message,
            details=exc.details
        )

        status_code = _get_status_code(exc)

        return JSONResponse(
            status_code=status_code,
            content=ErrorResponse(
                error_code=exc.error_code,
                message=exc.message,
                details=exc.details,
                timestamp=datetime.utcnow(),
                request_id=request.state.request_id
            ).model_dump(mode='json')
        )

    @app.exception_handler(Exception)
    async def generic_exception_handler(request: Request, exc: Exception):
        logger.error(
            "unhandled_exception",
            error=str(exc),
            exc_info=True
        )

        return JSONResponse(
            status_code=500,
            content=ErrorResponse(
                error_code="INTERNAL_ERROR",
                message="An unexpected error occurred",
                details={},
                timestamp=datetime.utcnow(),
                request_id=getattr(request.state, 'request_id', 'unknown')
            ).model_dump(mode='json')
        )

def _get_status_code(exc: AgentException) -> int:
    """예외 타입에 따른 HTTP 상태 코드 결정"""
    if isinstance(exc, ValidationError):
        return 400
    elif isinstance(exc, ResourceNotFoundError):
        return 404
    elif isinstance(exc, AgentTimeoutError):
        return 504
    elif isinstance(exc, ExternalServiceError):
        return 502
    else:
        return 500
```

## 에러 처리 미들웨어

```python
# app/api/middleware.py
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
import uuid
import time
import structlog

logger = structlog.get_logger()

class RequestContextMiddleware(BaseHTTPMiddleware):
    """요청 컨텍스트 미들웨어"""

    async def dispatch(self, request: Request, call_next):
        # 요청 ID 생성
        request_id = request.headers.get(
            "X-Request-ID",
            str(uuid.uuid4())
        )
        request.state.request_id = request_id

        # 로거에 컨텍스트 바인딩
        structlog.contextvars.bind_contextvars(request_id=request_id)

        start_time = time.time()

        try:
            response = await call_next(request)
            duration = time.time() - start_time

            logger.info(
                "request_completed",
                method=request.method,
                path=request.url.path,
                status_code=response.status_code,
                duration_ms=round(duration * 1000, 2)
            )

            response.headers["X-Request-ID"] = request_id
            return response

        except Exception as e:
            duration = time.time() - start_time
            logger.error(
                "request_failed",
                method=request.method,
                path=request.url.path,
                error=str(e),
                duration_ms=round(duration * 1000, 2)
            )
            raise
        finally:
            structlog.contextvars.unbind_contextvars("request_id")
```

## 재시도 데코레이터

```python
# app/core/retry.py
import asyncio
from functools import wraps
from typing import Callable, Type, Tuple
import structlog

logger = structlog.get_logger()

def retry(
    max_attempts: int = 3,
    delay: float = 1.0,
    backoff: float = 2.0,
    exceptions: Tuple[Type[Exception], ...] = (Exception,),
    on_retry: Callable = None
):
    """재시도 데코레이터

    Args:
        max_attempts: 최대 시도 횟수
        delay: 초기 대기 시간 (초)
        backoff: 대기 시간 증가율
        exceptions: 재시도할 예외 타입들
        on_retry: 재시도 시 호출할 콜백
    """
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            last_exception = None
            current_delay = delay

            for attempt in range(1, max_attempts + 1):
                try:
                    return await func(*args, **kwargs)
                except exceptions as e:
                    last_exception = e
                    logger.warning(
                        "retry_attempt",
                        function=func.__name__,
                        attempt=attempt,
                        max_attempts=max_attempts,
                        error=str(e)
                    )

                    if attempt < max_attempts:
                        if on_retry:
                            on_retry(attempt, e)
                        await asyncio.sleep(current_delay)
                        current_delay *= backoff

            raise last_exception

        return wrapper
    return decorator

# 사용 예시
@retry(max_attempts=3, delay=1.0, exceptions=(ExternalServiceError,))
async def call_external_api(url: str, data: dict):
    async with httpx.AsyncClient() as client:
        response = await client.post(url, json=data, timeout=30.0)
        if response.status_code >= 500:
            raise ExternalServiceError("api", response.status_code, "Server error")
        return response.json()
```

## 에러 복구 전략

```python
# app/core/recovery.py
from typing import Any, Callable, Optional
from app.core.exceptions import AgentException
import structlog

logger = structlog.get_logger()

class RecoveryStrategy:
    """에러 복구 전략"""

    async def fallback_with_cache(
        self,
        operation: Callable,
        cache_key: str,
        cache_client,
        *args,
        **kwargs
    ) -> Any:
        """캐시 폴백 전략"""
        try:
            result = await operation(*args, **kwargs)
            # 성공 시 캐시 업데이트
            await cache_client.set(cache_key, result)
            return result
        except Exception as e:
            logger.warning(
                "operation_failed_using_cache",
                cache_key=cache_key,
                error=str(e)
            )
            # 캐시에서 이전 결과 반환
            cached = await cache_client.get(cache_key)
            if cached:
                return cached
            raise

    async def fallback_with_default(
        self,
        operation: Callable,
        default_value: Any,
        *args,
        **kwargs
    ) -> Any:
        """기본값 폴백 전략"""
        try:
            return await operation(*args, **kwargs)
        except Exception as e:
            logger.warning(
                "operation_failed_using_default",
                error=str(e)
            )
            return default_value

    async def fallback_with_alternative(
        self,
        primary: Callable,
        alternative: Callable,
        *args,
        **kwargs
    ) -> Any:
        """대체 작업 폴백 전략"""
        try:
            return await primary(*args, **kwargs)
        except Exception as e:
            logger.warning(
                "primary_failed_trying_alternative",
                error=str(e)
            )
            return await alternative(*args, **kwargs)
```

## 앱 설정에 핸들러 등록

```python
# app/main.py
from fastapi import FastAPI
from app.api.exception_handlers import setup_exception_handlers
from app.api.middleware import RequestContextMiddleware

app = FastAPI()

# 미들웨어 등록
app.add_middleware(RequestContextMiddleware)

# 예외 핸들러 등록
setup_exception_handlers(app)
```
