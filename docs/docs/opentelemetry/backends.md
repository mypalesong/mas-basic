---
sidebar_position: 4
---

# 백엔드 설정

OpenTelemetry Collector와 백엔드 서비스(Jaeger, Prometheus, Grafana)를 설정하는 방법을 설명합니다.

## 아키텍처

```
┌─────────────────────────────────────────────────────────────────┐
│                        Agent Services                            │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐            │
│  │ Agent 1 │  │ Agent 2 │  │ Agent 3 │  │ Agent N │            │
│  └────┬────┘  └────┬────┘  └────┬────┘  └────┬────┘            │
│       │            │            │            │                  │
│       └────────────┴─────┬──────┴────────────┘                  │
│                          │ OTLP/gRPC                            │
├──────────────────────────┼──────────────────────────────────────┤
│                   ┌──────▼──────┐                               │
│                   │    OTEL     │                               │
│                   │  Collector  │                               │
│                   └──────┬──────┘                               │
│                          │                                      │
│         ┌────────────────┼────────────────┐                     │
│         │                │                │                     │
│  ┌──────▼──────┐  ┌──────▼──────┐  ┌──────▼──────┐             │
│  │   Jaeger    │  │ Prometheus  │  │    Loki     │             │
│  │   :16686    │  │   :9090     │  │   :3100     │             │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘             │
│         │                │                │                     │
│         └────────────────┼────────────────┘                     │
│                   ┌──────▼──────┐                               │
│                   │   Grafana   │                               │
│                   │    :3000    │                               │
│                   └─────────────┘                               │
└─────────────────────────────────────────────────────────────────┘
```

## Docker Compose 설정

```yaml
# docker-compose.observability.yml
version: '3.8'

services:
  # OpenTelemetry Collector
  otel-collector:
    image: otel/opentelemetry-collector-contrib:latest
    container_name: otel-collector
    command: ["--config=/etc/otel-collector-config.yaml"]
    volumes:
      - ./config/otel-collector-config.yaml:/etc/otel-collector-config.yaml
    ports:
      - "4317:4317"   # OTLP gRPC
      - "4318:4318"   # OTLP HTTP
      - "8888:8888"   # Prometheus metrics
      - "8889:8889"   # Prometheus exporter
    depends_on:
      - jaeger
      - prometheus

  # Jaeger - 분산 트레이싱
  jaeger:
    image: jaegertracing/all-in-one:latest
    container_name: jaeger
    environment:
      - COLLECTOR_OTLP_ENABLED=true
    ports:
      - "16686:16686"  # Jaeger UI
      - "14250:14250"  # gRPC
      - "14268:14268"  # HTTP
      - "4317"         # OTLP gRPC (internal)

  # Prometheus - 메트릭 수집
  prometheus:
    image: prom/prometheus:latest
    container_name: prometheus
    volumes:
      - ./config/prometheus.yml:/etc/prometheus/prometheus.yml
      - prometheus_data:/prometheus
    ports:
      - "9090:9090"
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.path=/prometheus'
      - '--web.enable-lifecycle'

  # Loki - 로그 수집
  loki:
    image: grafana/loki:latest
    container_name: loki
    ports:
      - "3100:3100"
    volumes:
      - ./config/loki-config.yaml:/etc/loki/local-config.yaml
      - loki_data:/loki
    command: -config.file=/etc/loki/local-config.yaml

  # Grafana - 대시보드
  grafana:
    image: grafana/grafana:latest
    container_name: grafana
    environment:
      - GF_SECURITY_ADMIN_USER=admin
      - GF_SECURITY_ADMIN_PASSWORD=admin
      - GF_USERS_ALLOW_SIGN_UP=false
    volumes:
      - ./config/grafana/provisioning:/etc/grafana/provisioning
      - grafana_data:/var/lib/grafana
    ports:
      - "3000:3000"
    depends_on:
      - prometheus
      - jaeger
      - loki

volumes:
  prometheus_data:
  loki_data:
  grafana_data:
```

## OpenTelemetry Collector 설정

```yaml
# config/otel-collector-config.yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318

processors:
  batch:
    timeout: 1s
    send_batch_size: 1024

  memory_limiter:
    check_interval: 1s
    limit_mib: 1000
    spike_limit_mib: 200

  attributes:
    actions:
      - key: environment
        value: development
        action: upsert

exporters:
  # Jaeger로 트레이스 전송
  otlp/jaeger:
    endpoint: jaeger:4317
    tls:
      insecure: true

  # Prometheus로 메트릭 전송
  prometheus:
    endpoint: 0.0.0.0:8889
    namespace: mas

  # Loki로 로그 전송
  loki:
    endpoint: http://loki:3100/loki/api/v1/push
    labels:
      resource:
        service.name: "service_name"

  # 디버깅용 콘솔 출력
  logging:
    loglevel: debug

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter, batch, attributes]
      exporters: [otlp/jaeger, logging]

    metrics:
      receivers: [otlp]
      processors: [memory_limiter, batch]
      exporters: [prometheus]

    logs:
      receivers: [otlp]
      processors: [memory_limiter, batch]
      exporters: [loki]
```

## Prometheus 설정

```yaml
# config/prometheus.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  # OTEL Collector 메트릭
  - job_name: 'otel-collector'
    static_configs:
      - targets: ['otel-collector:8889']

  # Agent 서비스 직접 스크래핑 (옵션)
  - job_name: 'agent-services'
    static_configs:
      - targets:
          - 'research-agent:8000'
          - 'analysis-agent:8000'
    metrics_path: /metrics

  # Prometheus 자체 메트릭
  - job_name: 'prometheus'
    static_configs:
      - targets: ['localhost:9090']
```

## Grafana 데이터소스 프로비저닝

```yaml
# config/grafana/provisioning/datasources/datasources.yml
apiVersion: 1

datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
    editable: false

  - name: Jaeger
    type: jaeger
    access: proxy
    url: http://jaeger:16686
    editable: false

  - name: Loki
    type: loki
    access: proxy
    url: http://loki:3100
    editable: false
```

## Grafana 대시보드

```yaml
# config/grafana/provisioning/dashboards/dashboards.yml
apiVersion: 1

providers:
  - name: 'default'
    orgId: 1
    folder: 'Multi-Agent System'
    type: file
    options:
      path: /etc/grafana/provisioning/dashboards/json
```

## 서비스 시작

```bash
# 관측성 스택 시작
docker-compose -f docker-compose.observability.yml up -d

# 로그 확인
docker-compose -f docker-compose.observability.yml logs -f otel-collector

# 상태 확인
docker-compose -f docker-compose.observability.yml ps
```

## 접속 URL

| 서비스 | URL | 용도 |
|--------|-----|------|
| Jaeger UI | http://localhost:16686 | 트레이스 조회 |
| Prometheus | http://localhost:9090 | 메트릭 쿼리 |
| Grafana | http://localhost:3000 | 대시보드 |
| Loki | http://localhost:3100 | 로그 API |

## 헬스체크

```bash
# OTEL Collector 상태
curl http://localhost:8888/metrics

# Jaeger 상태
curl http://localhost:16686/api/services

# Prometheus 상태
curl http://localhost:9090/-/healthy

# Loki 상태
curl http://localhost:3100/ready
```
