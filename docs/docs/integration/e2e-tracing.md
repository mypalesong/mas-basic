---
sidebar_position: 2
---

# E2E 트레이싱

Multi-Agent System에서 엔드투엔드 트레이스를 구현하는 방법을 설명합니다.

## 트레이스 흐름

```
┌──────────────────────────────────────────────────────────────────────┐
│                          E2E Trace Flow                               │
├──────────────────────────────────────────────────────────────────────┤
│                                                                        │
│  [1] Request                                                           │
│   │  trace_id: abc123                                                  │
│   ▼                                                                    │
│  ┌────────────────────┐                                               │
│  │    API Gateway     │  span: gateway.request                        │
│  │    span_id: s1     │                                               │
│  └─────────┬──────────┘                                               │
│            │                                                           │
│  [2] Start Workflow                                                    │
│   │  trace_id: abc123 (propagated)                                    │
│   ▼                                                                    │
│  ┌────────────────────┐                                               │
│  │     Temporal       │  span: workflow.multi_agent                   │
│  │    span_id: s2     │  parent: s1                                   │
│  └─────────┬──────────┘                                               │
│            │                                                           │
│  [3] Execute Activities                                                │
│   │                                                                    │
│   ├──────────────────────────────────────┐                            │
│   ▼                                      ▼                            │
│  ┌──────────────┐                ┌──────────────┐                     │
│  │   Research   │                │   Analysis   │                     │
│  │    Agent     │                │    Agent     │                     │
│  │  span_id: s3 │                │  span_id: s4 │                     │
│  │  parent: s2  │                │  parent: s2  │                     │
│  └──────────────┘                └──────────────┘                     │
│                                                                        │
│  [4] Response                                                          │
│   │  trace_id: abc123                                                  │
│   ▼                                                                    │
│  Complete                                                              │
│                                                                        │
└──────────────────────────────────────────────────────────────────────┘
```

## Gateway에서 트레이스 시작

```python
# gateway/app/main.py
from fastapi import FastAPI, Request
from opentelemetry import trace
from opentelemetry.propagate import inject

app = FastAPI()
tracer = trace.get_tracer(__name__)

@app.post("/api/v1/workflow/start")
async def start_workflow(request: Request, input_data: dict):
    with tracer.start_as_current_span(
        "gateway.start_workflow",
        kind=trace.SpanKind.SERVER
    ) as span:
        # 요청 정보 기록
        span.set_attribute("http.method", "POST")
        span.set_attribute("http.url", str(request.url))
        span.set_attribute("workflow.input_size", len(str(input_data)))

        # Temporal로 컨텍스트 전파를 위한 헤더 준비
        headers = {}
        inject(headers)

        # Temporal 워크플로우 시작
        workflow_id = await start_temporal_workflow(
            input_data,
            trace_headers=headers
        )

        span.set_attribute("workflow.id", workflow_id)

        return {"workflow_id": workflow_id, "status": "started"}
```

## Temporal 워크플로우에서 컨텍스트 전파

### 워크플로우 인터셉터

```python
# temporal/interceptors.py
from temporalio.worker import Interceptor
from temporalio.worker.workflow_sandbox import (
    SandboxedWorkflowRunner,
    UnsandboxedWorkflowRunner
)
from opentelemetry import trace
from opentelemetry.propagate import extract, inject
from opentelemetry.trace import SpanKind

class TracingInterceptor(Interceptor):
    """Temporal 트레이싱 인터셉터"""

    def __init__(self):
        self.tracer = trace.get_tracer(__name__)

    def intercept_workflow(
        self,
        next: WorkflowInboundInterceptor,
        input: ExecuteWorkflowInput
    ) -> WorkflowInboundInterceptor:
        return TracingWorkflowInterceptor(next, self.tracer)

    def intercept_activity(
        self,
        next: ActivityInboundInterceptor,
        input: ExecuteActivityInput
    ) -> ActivityInboundInterceptor:
        return TracingActivityInterceptor(next, self.tracer)

class TracingWorkflowInterceptor:
    def __init__(self, next_interceptor, tracer):
        self.next = next_interceptor
        self.tracer = tracer

    async def execute_workflow(self, input: ExecuteWorkflowInput):
        # 헤더에서 컨텍스트 추출
        ctx = extract(dict(input.headers or {}))

        with self.tracer.start_as_current_span(
            f"workflow.{input.workflow_type}",
            context=ctx,
            kind=SpanKind.INTERNAL
        ) as span:
            span.set_attribute("temporal.workflow_id", input.workflow_id)
            span.set_attribute("temporal.run_id", input.run_id)

            try:
                result = await self.next.execute_workflow(input)
                span.set_status(trace.StatusCode.OK)
                return result
            except Exception as e:
                span.set_status(trace.StatusCode.ERROR, str(e))
                span.record_exception(e)
                raise

class TracingActivityInterceptor:
    def __init__(self, next_interceptor, tracer):
        self.next = next_interceptor
        self.tracer = tracer

    async def execute_activity(self, input: ExecuteActivityInput):
        # 헤더에서 컨텍스트 추출
        ctx = extract(dict(input.headers or {}))

        with self.tracer.start_as_current_span(
            f"activity.{input.activity_type}",
            context=ctx,
            kind=SpanKind.INTERNAL
        ) as span:
            span.set_attribute("temporal.activity_id", input.activity_id)

            try:
                result = await self.next.execute_activity(input)
                span.set_status(trace.StatusCode.OK)
                return result
            except Exception as e:
                span.set_status(trace.StatusCode.ERROR, str(e))
                span.record_exception(e)
                raise
```

### 워크플로우에서 액티비티 호출 시 컨텍스트 전달

```python
# temporal/workflows.py
from temporalio import workflow
from opentelemetry.propagate import inject

@workflow.defn
class MultiAgentWorkflow:

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        # 현재 트레이스 컨텍스트를 헤더에 주입
        headers = {}
        # Note: 워크플로우 내에서는 직접 inject 불가
        # 대신 workflow context를 사용

        result = await workflow.execute_activity(
            research_activity,
            args=[input_data],
            start_to_close_timeout=timedelta(minutes=5),
            # 헤더를 통해 컨텍스트 전파
            headers=headers
        )

        return result
```

## Agent 서비스에서 트레이스 수신

```python
# agents/research/app/main.py
from fastapi import FastAPI, Request
from opentelemetry import trace
from opentelemetry.propagate import extract

app = FastAPI()
tracer = trace.get_tracer(__name__)

@app.post("/api/v1/execute")
async def execute(request: Request, task_data: dict):
    # 헤더에서 트레이스 컨텍스트 추출
    ctx = extract(dict(request.headers))

    with tracer.start_as_current_span(
        "research_agent.execute",
        context=ctx,
        kind=trace.SpanKind.SERVER
    ) as span:
        span.set_attribute("agent.type", "research")
        span.set_attribute("task.query", task_data.get("query", ""))

        # 내부 처리 span
        with tracer.start_as_current_span("research.search") as search_span:
            results = await perform_search(task_data["query"])
            search_span.set_attribute("results.count", len(results))

        with tracer.start_as_current_span("research.filter") as filter_span:
            filtered = filter_results(results)
            filter_span.set_attribute("filtered.count", len(filtered))

        return {"results": filtered}
```

## 외부 서비스 호출 트레이싱

```python
# agents/research/app/external.py
import httpx
from opentelemetry import trace
from opentelemetry.propagate import inject
from opentelemetry.trace import SpanKind

tracer = trace.get_tracer(__name__)

async def call_search_api(query: str) -> dict:
    with tracer.start_as_current_span(
        "external.search_api",
        kind=SpanKind.CLIENT
    ) as span:
        span.set_attribute("http.method", "GET")
        span.set_attribute("http.url", "https://api.search.com/search")
        span.set_attribute("search.query", query)

        headers = {"Content-Type": "application/json"}
        # 트레이스 컨텍스트 주입
        inject(headers)

        async with httpx.AsyncClient() as client:
            response = await client.get(
                "https://api.search.com/search",
                params={"q": query},
                headers=headers
            )

            span.set_attribute("http.status_code", response.status_code)

            if response.status_code >= 400:
                span.set_status(
                    trace.StatusCode.ERROR,
                    f"HTTP {response.status_code}"
                )

            return response.json()
```

## Jaeger에서 트레이스 확인

### 트레이스 검색

1. Jaeger UI 접속: http://localhost:16686
2. Service 선택: `gateway` 또는 특정 agent
3. Operation 선택: `gateway.start_workflow`
4. Find Traces 클릭

### 트레이스 상세 보기

```
Trace: abc123def456...
Duration: 2.5s
Services: 4

├── gateway.start_workflow (50ms)
│   └── temporal.workflow.MultiAgentWorkflow (2.4s)
│       ├── activity.research_activity (1.2s)
│       │   ├── research_agent.execute (1.1s)
│       │   │   ├── research.search (800ms)
│       │   │   │   └── external.search_api (750ms)
│       │   │   └── research.filter (50ms)
│       ├── activity.analysis_activity (800ms)
│       │   └── analysis_agent.execute (750ms)
│       │       ├── analysis.process (500ms)
│       │       └── analysis.summarize (200ms)
│       └── activity.decision_activity (300ms)
│           └── decision_agent.execute (250ms)
```

## 디버깅 팁

### 트레이스가 연결되지 않을 때

1. 헤더 전파 확인:
```python
print(f"Propagated headers: {headers}")
```

2. 컨텍스트 추출 확인:
```python
ctx = extract(dict(request.headers))
print(f"Extracted context: {ctx}")
```

3. Span 부모 관계 확인:
```python
span = trace.get_current_span()
print(f"Parent span context: {span.get_span_context()}")
```

### 커스텀 속성으로 디버깅

```python
span.set_attribute("debug.request_id", request_id)
span.set_attribute("debug.user_id", user_id)
span.set_attribute("debug.environment", "development")

# 이벤트 추가
span.add_event(
    "checkpoint",
    {
        "step": "validation_complete",
        "items_processed": 100
    }
)
```
