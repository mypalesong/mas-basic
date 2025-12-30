---
sidebar_position: 1
---

# 시스템 통합 개요

FastAPI, OpenTelemetry, Temporal을 통합하여 완전한 Multi-Agent System을 구축하는 방법을 설명합니다.

## 통합 아키텍처

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Multi-Agent System Integration                    │
├─────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  ┌─────────────────────────────────────────────────────────────────┐ │
│  │                        API Gateway                               │ │
│  │                    (FastAPI + OTEL)                              │ │
│  └─────────────────────────────┬───────────────────────────────────┘ │
│                                │                                     │
│  ┌─────────────────────────────▼───────────────────────────────────┐ │
│  │                     Temporal Server                              │ │
│  │                  (Workflow Orchestration)                        │ │
│  └─────────────────────────────┬───────────────────────────────────┘ │
│                                │                                     │
│  ┌──────────────┬──────────────┼──────────────┬──────────────┐      │
│  │              │              │              │              │      │
│  ▼              ▼              ▼              ▼              ▼      │
│  ┌────────┐  ┌────────┐  ┌────────┐  ┌────────┐  ┌────────┐        │
│  │Research│  │Analysis│  │Decision│  │ Action │  │ Report │        │
│  │ Agent  │  │ Agent  │  │ Agent  │  │ Agent  │  │ Agent  │        │
│  │FastAPI │  │FastAPI │  │FastAPI │  │FastAPI │  │FastAPI │        │
│  │+ OTEL  │  │+ OTEL  │  │+ OTEL  │  │+ OTEL  │  │+ OTEL  │        │
│  └────┬───┘  └────┬───┘  └────┬───┘  └────┬───┘  └────┬───┘        │
│       │           │           │           │           │            │
│       └───────────┴───────────┼───────────┴───────────┘            │
│                               │                                     │
│                      ┌────────▼────────┐                            │
│                      │  OTEL Collector │                            │
│                      └────────┬────────┘                            │
│                               │                                     │
│         ┌─────────────────────┼─────────────────────┐               │
│         │                     │                     │               │
│  ┌──────▼──────┐      ┌───────▼───────┐     ┌──────▼──────┐        │
│  │   Jaeger    │      │  Prometheus   │     │   Grafana   │        │
│  │  (Traces)   │      │  (Metrics)    │     │ (Dashboard) │        │
│  └─────────────┘      └───────────────┘     └─────────────┘        │
│                                                                       │
└─────────────────────────────────────────────────────────────────────┘
```

## 핵심 통합 포인트

### 1. 트레이스 컨텍스트 전파

모든 컴포넌트 간 트레이스 ID가 전파됩니다:

```
Request → Gateway → Temporal → Agent A → Agent B → Response
   │         │          │         │          │
   └─────────┴──────────┴─────────┴──────────┴── Same Trace ID
```

### 2. 메트릭 수집 지점

| 컴포넌트 | 수집 메트릭 |
|---------|------------|
| API Gateway | 요청 수, 응답 시간, 에러율 |
| Temporal | 워크플로우 실행 수, 지연 시간 |
| Agent | 태스크 처리량, 성공률 |
| System | CPU, 메모리, 네트워크 |

### 3. 로그 상관관계

모든 로그에 trace_id가 포함되어 단일 요청의 전체 흐름 추적:

```json
{
  "timestamp": "2024-01-15T10:30:45Z",
  "level": "INFO",
  "trace_id": "abc123...",
  "span_id": "def456...",
  "service": "research-agent",
  "message": "Task completed",
  "duration_ms": 245
}
```

## 프로젝트 구조

```
multi-agent-system/
├── docker-compose.yml           # 전체 시스템 구성
├── gateway/                      # API Gateway
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   └── telemetry/
│   └── Dockerfile
├── agents/
│   ├── research/                 # Research Agent
│   │   ├── app/
│   │   └── Dockerfile
│   ├── analysis/                 # Analysis Agent
│   │   ├── app/
│   │   └── Dockerfile
│   └── decision/                 # Decision Agent
│       ├── app/
│       └── Dockerfile
├── temporal/
│   ├── workflows/               # 워크플로우 정의
│   ├── activities/              # 액티비티 정의
│   └── worker/                  # Worker 구성
├── config/
│   ├── otel-collector.yaml     # OTEL Collector 설정
│   ├── prometheus.yml          # Prometheus 설정
│   └── grafana/                # Grafana 대시보드
└── tests/
    ├── integration/            # 통합 테스트
    └── e2e/                    # E2E 테스트
```

## 메인 Docker Compose

```yaml
# docker-compose.yml
version: '3.8'

services:
  # === API Gateway ===
  gateway:
    build: ./gateway
    ports:
      - "8000:8000"
    environment:
      - OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4317
      - TEMPORAL_HOST=temporal:7233
    depends_on:
      - temporal
      - otel-collector

  # === Agent Services ===
  research-agent:
    build: ./agents/research
    environment:
      - OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4317
      - SERVICE_NAME=research-agent
    depends_on:
      - otel-collector

  analysis-agent:
    build: ./agents/analysis
    environment:
      - OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4317
      - SERVICE_NAME=analysis-agent
    depends_on:
      - otel-collector

  decision-agent:
    build: ./agents/decision
    environment:
      - OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4317
      - SERVICE_NAME=decision-agent
    depends_on:
      - otel-collector

  # === Temporal Worker ===
  temporal-worker:
    build: ./temporal
    environment:
      - TEMPORAL_HOST=temporal:7233
      - OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4317
    depends_on:
      - temporal
      - research-agent
      - analysis-agent
      - decision-agent

  # === Temporal Server ===
  temporal:
    image: temporalio/auto-setup:latest
    ports:
      - "7233:7233"
    environment:
      - DB=postgresql
      - POSTGRES_SEEDS=temporal-db

  temporal-db:
    image: postgres:15
    environment:
      - POSTGRES_USER=temporal
      - POSTGRES_PASSWORD=temporal

  temporal-ui:
    image: temporalio/ui:latest
    ports:
      - "8080:8080"
    environment:
      - TEMPORAL_ADDRESS=temporal:7233

  # === Observability Stack ===
  otel-collector:
    image: otel/opentelemetry-collector-contrib:latest
    volumes:
      - ./config/otel-collector.yaml:/etc/otel-collector-config.yaml
    command: ["--config=/etc/otel-collector-config.yaml"]
    ports:
      - "4317:4317"
      - "4318:4318"

  jaeger:
    image: jaegertracing/all-in-one:latest
    ports:
      - "16686:16686"

  prometheus:
    image: prom/prometheus:latest
    volumes:
      - ./config/prometheus.yml:/etc/prometheus/prometheus.yml
    ports:
      - "9090:9090"

  grafana:
    image: grafana/grafana:latest
    ports:
      - "3000:3000"
    volumes:
      - ./config/grafana/provisioning:/etc/grafana/provisioning

networks:
  default:
    name: mas-network
```

## 빠른 시작

```bash
# 1. 전체 시스템 시작
docker-compose up -d

# 2. 상태 확인
docker-compose ps

# 3. 워크플로우 실행 테스트
curl -X POST http://localhost:8000/api/v1/workflow/start \
  -H "Content-Type: application/json" \
  -d '{"query": "Multi-agent system 연구", "options": {}}'

# 4. 트레이스 확인
# Jaeger UI: http://localhost:16686

# 5. 메트릭 확인
# Grafana: http://localhost:3000 (admin/admin)
```

## 다음 단계

- [E2E 트레이싱](./e2e-tracing) - 엔드투엔드 트레이스 구현
- [모니터링 대시보드](./monitoring) - Grafana 대시보드 설정
