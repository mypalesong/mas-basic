---
sidebar_position: 3
---

# 로그 통합

OpenTelemetry와 구조화된 로깅을 통합하여 트레이스와 로그를 연결하는 방법을 설명합니다.

## Structlog 설정

```python
# app/telemetry/logging.py
import structlog
import logging
import sys
from opentelemetry import trace
from opentelemetry.trace import get_current_span

def add_trace_context(logger, method_name, event_dict):
    """트레이스 컨텍스트를 로그에 추가"""
    span = get_current_span()
    if span.is_recording():
        ctx = span.get_span_context()
        event_dict["trace_id"] = format(ctx.trace_id, "032x")
        event_dict["span_id"] = format(ctx.span_id, "016x")
    return event_dict

def setup_logging(log_level: str = "INFO", json_format: bool = True):
    """로깅 설정"""

    # 프로세서 체인 구성
    processors = [
        structlog.contextvars.merge_contextvars,
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso"),
        add_trace_context,  # 트레이스 컨텍스트 추가
        structlog.processors.StackInfoRenderer(),
        structlog.processors.format_exc_info,
    ]

    if json_format:
        processors.append(structlog.processors.JSONRenderer())
    else:
        processors.append(structlog.dev.ConsoleRenderer())

    structlog.configure(
        processors=processors,
        wrapper_class=structlog.make_filtering_bound_logger(
            getattr(logging, log_level)
        ),
        context_class=dict,
        logger_factory=structlog.PrintLoggerFactory(),
        cache_logger_on_first_use=True,
    )

    # 표준 라이브러리 로거도 structlog로 리다이렉트
    logging.basicConfig(
        format="%(message)s",
        stream=sys.stdout,
        level=getattr(logging, log_level)
    )

def get_logger(name: str = None):
    """로거 인스턴스 가져오기"""
    return structlog.get_logger(name)
```

## 로깅 패턴

### 기본 사용

```python
from app.telemetry.logging import get_logger

logger = get_logger(__name__)

async def process_task(task_id: str, data: dict):
    logger.info(
        "task_started",
        task_id=task_id,
        data_size=len(str(data))
    )

    try:
        result = await execute(data)
        logger.info(
            "task_completed",
            task_id=task_id,
            result_count=len(result)
        )
        return result

    except Exception as e:
        logger.error(
            "task_failed",
            task_id=task_id,
            error=str(e),
            exc_info=True
        )
        raise
```

### 컨텍스트 바인딩

```python
import structlog

async def handle_request(request_id: str, user_id: str):
    # 요청 전체에 걸쳐 컨텍스트 바인딩
    structlog.contextvars.bind_contextvars(
        request_id=request_id,
        user_id=user_id
    )

    try:
        logger.info("request_started")

        # 이후 모든 로그에 request_id, user_id 자동 포함
        result = await process_something()

        logger.info("request_completed")
        return result

    finally:
        structlog.contextvars.unbind_contextvars(
            "request_id", "user_id"
        )
```

### 에이전트별 로거

```python
# app/core/agents/base.py
from app.telemetry.logging import get_logger

class BaseAgent:
    def __init__(self, agent_id: str, agent_type: str):
        self.agent_id = agent_id
        # 에이전트 컨텍스트가 바인딩된 로거
        self.logger = get_logger().bind(
            agent_id=agent_id,
            agent_type=agent_type
        )

    async def execute(self, task):
        self.logger.info("execution_started", task_id=task.id)

        try:
            result = await self.process(task)
            self.logger.info(
                "execution_completed",
                task_id=task.id,
                success=True
            )
            return result

        except Exception as e:
            self.logger.error(
                "execution_failed",
                task_id=task.id,
                error=str(e)
            )
            raise
```

## 로그와 트레이스 연결

### Span 이벤트로 로그 기록

```python
from opentelemetry import trace

tracer = trace.get_tracer(__name__)

async def complex_operation(data: dict):
    with tracer.start_as_current_span("complex_operation") as span:
        # Span 이벤트로 로그 기록
        span.add_event(
            "operation_started",
            {"data_size": len(str(data))}
        )

        try:
            result = await step_one(data)
            span.add_event("step_one_completed")

            result = await step_two(result)
            span.add_event("step_two_completed")

            return result

        except Exception as e:
            span.add_event(
                "operation_failed",
                {"error": str(e)}
            )
            raise
```

### 커스텀 로그 프로세서

```python
# app/telemetry/otel_logging.py
from opentelemetry._logs import set_logger_provider
from opentelemetry.sdk._logs import LoggerProvider, LoggingHandler
from opentelemetry.sdk._logs.export import BatchLogRecordProcessor
from opentelemetry.exporter.otlp.proto.grpc._log_exporter import OTLPLogExporter

from app.config import get_settings

def setup_otel_logging():
    """OpenTelemetry 로그 설정"""
    settings = get_settings()

    # LoggerProvider 설정
    logger_provider = LoggerProvider()

    # OTLP 로그 익스포터
    exporter = OTLPLogExporter(
        endpoint=settings.otel_endpoint,
        insecure=True
    )

    logger_provider.add_log_record_processor(
        BatchLogRecordProcessor(exporter)
    )

    set_logger_provider(logger_provider)

    # Python 로깅에 핸들러 추가
    handler = LoggingHandler(
        level=logging.DEBUG,
        logger_provider=logger_provider
    )

    logging.getLogger().addHandler(handler)
```

## 로그 출력 예시

JSON 포맷 로그 출력:

```json
{
  "event": "task_completed",
  "level": "info",
  "timestamp": "2024-01-15T10:30:45.123Z",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "span_id": "00f067aa0ba902b7",
  "agent_id": "research-agent-1",
  "agent_type": "research",
  "task_id": "task-123",
  "result_count": 15,
  "duration_ms": 245
}
```

## 로그 분석 쿼리 (Loki)

```logql
# 특정 트레이스의 모든 로그
{service_name="agent-service"} |= "trace_id=4bf92f3577b34da6a3ce929d0e0e4736"

# 에러 로그만 필터
{service_name="agent-service"} | json | level="error"

# 특정 에이전트의 로그
{service_name="agent-service"} | json | agent_id="research-agent-1"

# 느린 작업 로그 (1초 이상)
{service_name="agent-service"} | json | duration_ms > 1000
```

## 로그 레벨 가이드

| 레벨 | 사용 시점 |
|------|----------|
| **DEBUG** | 상세한 디버깅 정보, 변수 값 |
| **INFO** | 정상적인 작업 흐름, 주요 이벤트 |
| **WARNING** | 예상치 못한 상황, 복구 가능한 문제 |
| **ERROR** | 에러 발생, 작업 실패 |
| **CRITICAL** | 시스템 심각한 문제, 즉각 조치 필요 |
