---
sidebar_position: 2
---

# 메트릭 수집

OpenTelemetry를 사용하여 Multi-Agent System의 메트릭을 수집하고 모니터링하는 방법을 설명합니다.

## 메트릭 유형

| 유형 | 설명 | 사용 예시 |
|------|------|----------|
| **Counter** | 증가만 하는 누적 값 | 요청 수, 에러 수 |
| **UpDownCounter** | 증가/감소하는 값 | 활성 연결 수 |
| **Gauge** | 현재 상태 값 | CPU 사용률, 메모리 |
| **Histogram** | 값의 분포 | 응답 시간, 요청 크기 |

## 메트릭 설정

```python
# app/telemetry/metrics.py
from opentelemetry import metrics
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.exporter.otlp.proto.grpc.metric_exporter import OTLPMetricExporter
from opentelemetry.sdk.resources import Resource, SERVICE_NAME

from app.config import get_settings

def setup_metrics():
    """메트릭 수집 설정"""
    settings = get_settings()

    resource = Resource.create({
        SERVICE_NAME: settings.service_name
    })

    # OTLP 메트릭 익스포터
    exporter = OTLPMetricExporter(
        endpoint=settings.otel_endpoint,
        insecure=True
    )

    # 주기적으로 메트릭 전송 (30초마다)
    reader = PeriodicExportingMetricReader(
        exporter,
        export_interval_millis=30000
    )

    provider = MeterProvider(
        resource=resource,
        metric_readers=[reader]
    )

    metrics.set_meter_provider(provider)

def get_meter(name: str = __name__):
    """Meter 인스턴스 가져오기"""
    return metrics.get_meter(name)
```

## 에이전트 메트릭 구현

```python
# app/telemetry/agent_metrics.py
from opentelemetry import metrics
from typing import Dict, Any
import time

meter = metrics.get_meter("agent-service")

# Counter: 총 태스크 실행 수
task_counter = meter.create_counter(
    name="agent.tasks.total",
    description="Total number of tasks executed",
    unit="1"
)

# Counter: 에러 수
error_counter = meter.create_counter(
    name="agent.errors.total",
    description="Total number of errors",
    unit="1"
)

# Histogram: 태스크 실행 시간
task_duration = meter.create_histogram(
    name="agent.task.duration",
    description="Task execution duration",
    unit="ms"
)

# UpDownCounter: 활성 태스크 수
active_tasks = meter.create_up_down_counter(
    name="agent.tasks.active",
    description="Number of currently active tasks",
    unit="1"
)

# Gauge: 에이전트 상태 (콜백 기반)
def get_agent_status():
    # 에이전트 상태 조회 로직
    return [
        metrics.Observation(1, {"agent_id": "agent-1", "status": "healthy"}),
        metrics.Observation(0, {"agent_id": "agent-2", "status": "unhealthy"})
    ]

agent_status_gauge = meter.create_observable_gauge(
    name="agent.status",
    callbacks=[get_agent_status],
    description="Agent health status",
    unit="1"
)

class AgentMetrics:
    """에이전트 메트릭 헬퍼 클래스"""

    def __init__(self, agent_id: str, agent_type: str):
        self.agent_id = agent_id
        self.agent_type = agent_type
        self.common_attributes = {
            "agent.id": agent_id,
            "agent.type": agent_type
        }

    def record_task_start(self):
        """태스크 시작 기록"""
        active_tasks.add(1, self.common_attributes)
        return time.time()

    def record_task_complete(self, start_time: float, success: bool):
        """태스크 완료 기록"""
        duration_ms = (time.time() - start_time) * 1000

        active_tasks.add(-1, self.common_attributes)
        task_counter.add(1, {
            **self.common_attributes,
            "success": str(success).lower()
        })
        task_duration.record(duration_ms, self.common_attributes)

    def record_error(self, error_type: str):
        """에러 기록"""
        error_counter.add(1, {
            **self.common_attributes,
            "error.type": error_type
        })
```

## 미들웨어에서 메트릭 수집

```python
# app/api/middleware.py
from starlette.middleware.base import BaseHTTPMiddleware
from fastapi import Request
import time

from app.telemetry.agent_metrics import meter

# HTTP 요청 메트릭
http_request_counter = meter.create_counter(
    name="http.requests.total",
    description="Total HTTP requests",
    unit="1"
)

http_request_duration = meter.create_histogram(
    name="http.request.duration",
    description="HTTP request duration",
    unit="ms"
)

class MetricsMiddleware(BaseHTTPMiddleware):
    """HTTP 요청 메트릭 미들웨어"""

    async def dispatch(self, request: Request, call_next):
        start_time = time.time()

        try:
            response = await call_next(request)

            duration_ms = (time.time() - start_time) * 1000

            attributes = {
                "http.method": request.method,
                "http.route": request.url.path,
                "http.status_code": response.status_code,
            }

            http_request_counter.add(1, attributes)
            http_request_duration.record(duration_ms, attributes)

            return response

        except Exception as e:
            duration_ms = (time.time() - start_time) * 1000

            attributes = {
                "http.method": request.method,
                "http.route": request.url.path,
                "http.status_code": 500,
                "error": True
            }

            http_request_counter.add(1, attributes)
            http_request_duration.record(duration_ms, attributes)
            raise
```

## 비즈니스 메트릭

```python
# app/telemetry/business_metrics.py
from opentelemetry import metrics

meter = metrics.get_meter("business-metrics")

# 검색 결과 수
search_results_histogram = meter.create_histogram(
    name="agent.search.results_count",
    description="Number of search results returned",
    unit="1"
)

# 분석 신뢰도 점수
analysis_confidence = meter.create_histogram(
    name="agent.analysis.confidence_score",
    description="Analysis confidence score",
    unit="1"
)

# 워크플로우 완료율
workflow_completion = meter.create_counter(
    name="workflow.completions.total",
    description="Total workflow completions",
    unit="1"
)

def record_search_results(agent_id: str, query_type: str, count: int):
    """검색 결과 수 기록"""
    search_results_histogram.record(
        count,
        {
            "agent.id": agent_id,
            "query.type": query_type
        }
    )

def record_analysis_confidence(agent_id: str, analysis_type: str, score: float):
    """분석 신뢰도 기록"""
    analysis_confidence.record(
        score,
        {
            "agent.id": agent_id,
            "analysis.type": analysis_type
        }
    )

def record_workflow_completion(workflow_type: str, success: bool):
    """워크플로우 완료 기록"""
    workflow_completion.add(
        1,
        {
            "workflow.type": workflow_type,
            "success": str(success).lower()
        }
    )
```

## 메트릭 사용 예시

```python
# app/core/agents/research.py
from app.telemetry.agent_metrics import AgentMetrics
from app.telemetry.business_metrics import record_search_results

class ResearchAgent:
    def __init__(self, agent_id: str):
        self.agent_id = agent_id
        self.metrics = AgentMetrics(agent_id, "research")

    async def search(self, query: str) -> list:
        start_time = self.metrics.record_task_start()

        try:
            results = await self._perform_search(query)

            # 비즈니스 메트릭 기록
            record_search_results(
                self.agent_id,
                "web_search",
                len(results)
            )

            self.metrics.record_task_complete(start_time, success=True)
            return results

        except Exception as e:
            self.metrics.record_error(type(e).__name__)
            self.metrics.record_task_complete(start_time, success=False)
            raise
```

## Prometheus 쿼리 예시

```promql
# 분당 요청 수
rate(http_requests_total[1m])

# 평균 응답 시간
histogram_quantile(0.95, rate(http_request_duration_bucket[5m]))

# 에러율
sum(rate(agent_errors_total[5m])) / sum(rate(agent_tasks_total[5m]))

# 활성 태스크 수
agent_tasks_active

# 에이전트별 성공률
sum(rate(agent_tasks_total{success="true"}[5m])) by (agent_id)
/
sum(rate(agent_tasks_total[5m])) by (agent_id)
```
