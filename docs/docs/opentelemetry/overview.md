---
sidebar_position: 1
---

# OpenTelemetry 개요

OpenTelemetry를 사용하여 Multi-Agent System의 분산 트레이싱과 관측성을 구현하는 방법을 설명합니다.

## OpenTelemetry란?

OpenTelemetry(OTel)는 분산 시스템에서 텔레메트리 데이터(트레이스, 메트릭, 로그)를 수집하기 위한 오픈소스 관측성 프레임워크입니다.

### 핵심 개념

```
┌─────────────────────────────────────────────────────────────────┐
│                     OpenTelemetry Architecture                   │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐          │
│  │   Traces    │    │   Metrics   │    │    Logs     │          │
│  │             │    │             │    │             │          │
│  │  Request    │    │  Counter    │    │  Structured │          │
│  │  Flow       │    │  Gauge      │    │  Events     │          │
│  │  Timing     │    │  Histogram  │    │  Errors     │          │
│  └──────┬──────┘    └──────┬──────┘    └──────┬──────┘          │
│         │                  │                  │                  │
│         └──────────────────┼──────────────────┘                  │
│                            │                                     │
│                   ┌────────▼────────┐                            │
│                   │  OTEL Collector │                            │
│                   └────────┬────────┘                            │
│                            │                                     │
│         ┌──────────────────┼──────────────────┐                  │
│         │                  │                  │                  │
│  ┌──────▼──────┐    ┌──────▼──────┐    ┌──────▼──────┐          │
│  │   Jaeger    │    │ Prometheus  │    │    Loki     │          │
│  │   (Traces)  │    │  (Metrics)  │    │   (Logs)    │          │
│  └─────────────┘    └─────────────┘    └─────────────┘          │
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

### 주요 컴포넌트

| 컴포넌트 | 설명 |
|---------|------|
| **Trace** | 요청이 시스템을 통과하는 전체 경로 |
| **Span** | 하나의 작업 단위 (트레이스의 구성 요소) |
| **Context** | 서비스 간 전파되는 메타데이터 |
| **Exporter** | 텔레메트리 데이터를 백엔드로 전송 |

## 설치 및 설정

### 의존성 설치

```bash
pip install opentelemetry-api \
    opentelemetry-sdk \
    opentelemetry-instrumentation-fastapi \
    opentelemetry-instrumentation-httpx \
    opentelemetry-exporter-otlp-proto-grpc
```

### 기본 설정

```python
# app/telemetry/tracing.py
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource, SERVICE_NAME, SERVICE_VERSION
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor

from app.config import get_settings

def setup_telemetry(app):
    """OpenTelemetry 설정"""
    settings = get_settings()

    # 리소스 정의 (서비스 식별 정보)
    resource = Resource.create({
        SERVICE_NAME: settings.service_name,
        SERVICE_VERSION: settings.service_version,
        "deployment.environment": settings.environment,
    })

    # TracerProvider 설정
    provider = TracerProvider(resource=resource)

    # OTLP Exporter 설정 (Collector로 전송)
    otlp_exporter = OTLPSpanExporter(
        endpoint=settings.otel_endpoint,
        insecure=True  # 개발 환경에서만
    )

    # BatchSpanProcessor로 배치 처리
    provider.add_span_processor(
        BatchSpanProcessor(otlp_exporter)
    )

    # 글로벌 TracerProvider 등록
    trace.set_tracer_provider(provider)

    # FastAPI 자동 계측
    FastAPIInstrumentor.instrument_app(app)

    # HTTPX 클라이언트 자동 계측
    HTTPXClientInstrumentor().instrument()

def get_tracer(name: str = __name__):
    """Tracer 인스턴스 가져오기"""
    return trace.get_tracer(name)
```

## Span 생성 및 관리

### 수동 Span 생성

```python
from opentelemetry import trace
from opentelemetry.trace import Status, StatusCode

tracer = trace.get_tracer(__name__)

async def process_task(task_id: str, data: dict):
    # 새 Span 생성
    with tracer.start_as_current_span(
        "process_task",
        attributes={
            "task.id": task_id,
            "task.type": data.get("type", "unknown")
        }
    ) as span:
        try:
            # 작업 수행
            result = await execute_task(data)

            # 성공 시 추가 속성
            span.set_attribute("task.result_count", len(result))
            span.set_status(Status(StatusCode.OK))

            return result

        except Exception as e:
            # 에러 기록
            span.set_status(Status(StatusCode.ERROR, str(e)))
            span.record_exception(e)
            raise
```

### 중첩 Span

```python
async def multi_step_operation(data: dict):
    with tracer.start_as_current_span("multi_step_operation") as parent_span:

        # Step 1: 데이터 검증
        with tracer.start_as_current_span("validate_data") as span:
            span.set_attribute("data.size", len(str(data)))
            validated = await validate(data)

        # Step 2: 데이터 처리
        with tracer.start_as_current_span("process_data") as span:
            processed = await process(validated)

        # Step 3: 결과 저장
        with tracer.start_as_current_span("save_result") as span:
            result = await save(processed)
            span.set_attribute("result.id", result.id)

        return result
```

### 비동기 컨텍스트 전파

```python
import asyncio
from opentelemetry.context import attach, detach, get_current

async def parallel_operations():
    with tracer.start_as_current_span("parallel_operations"):
        # 현재 컨텍스트 저장
        ctx = get_current()

        async def operation_with_context(name: str):
            # 컨텍스트 복원
            token = attach(ctx)
            try:
                with tracer.start_as_current_span(f"operation_{name}"):
                    await asyncio.sleep(0.1)
                    return f"result_{name}"
            finally:
                detach(token)

        # 병렬 실행
        results = await asyncio.gather(
            operation_with_context("a"),
            operation_with_context("b"),
            operation_with_context("c")
        )

        return results
```

## 서비스 간 컨텍스트 전파

### HTTP 헤더를 통한 전파

```python
import httpx
from opentelemetry.propagate import inject, extract
from opentelemetry.trace import SpanKind

async def call_another_service(data: dict):
    with tracer.start_as_current_span(
        "call_another_service",
        kind=SpanKind.CLIENT
    ) as span:
        headers = {}

        # 트레이스 컨텍스트를 헤더에 주입
        inject(headers)

        span.set_attribute("http.url", "http://other-service/api")
        span.set_attribute("http.method", "POST")

        async with httpx.AsyncClient() as client:
            response = await client.post(
                "http://other-service/api",
                json=data,
                headers=headers
            )

            span.set_attribute("http.status_code", response.status_code)
            return response.json()
```

### 수신 측 컨텍스트 추출

```python
from fastapi import Request
from opentelemetry.propagate import extract
from opentelemetry.trace import SpanKind

@app.post("/api/endpoint")
async def endpoint(request: Request, data: dict):
    # 요청 헤더에서 컨텍스트 추출
    ctx = extract(dict(request.headers))

    with tracer.start_as_current_span(
        "handle_request",
        context=ctx,
        kind=SpanKind.SERVER
    ) as span:
        # 요청 처리
        result = await process(data)
        return result
```

## 다음 단계

- [메트릭 수집](./metrics) - 커스텀 메트릭 구현
- [로그 통합](./logging) - 구조화된 로그와 트레이스 연결
- [백엔드 설정](./backends) - Jaeger, Prometheus 설정
