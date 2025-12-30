---
sidebar_position: 3
---

# 모니터링 대시보드

Grafana를 사용하여 Multi-Agent System을 모니터링하는 대시보드를 구성하는 방법을 설명합니다.

## 대시보드 개요

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Multi-Agent System Dashboard                      │
├──────────────────────────┬──────────────────────────────────────────┤
│   System Overview        │         Agent Performance                 │
│  ┌─────────────────────┐ │  ┌─────────────────────────────────────┐ │
│  │ Request Rate: 150/s │ │  │ Research: 95% success | 250ms avg  │ │
│  │ Error Rate: 0.5%    │ │  │ Analysis: 92% success | 500ms avg  │ │
│  │ Active Workflows: 25│ │  │ Decision: 98% success | 100ms avg  │ │
│  └─────────────────────┘ │  └─────────────────────────────────────┘ │
├──────────────────────────┼──────────────────────────────────────────┤
│   Workflow Metrics       │         Trace Explorer                    │
│  ┌─────────────────────┐ │  ┌─────────────────────────────────────┐ │
│  │ [Graph: Duration]   │ │  │ Recent Traces                       │ │
│  │                     │ │  │ - abc123: 2.5s SUCCESS              │ │
│  │                     │ │  │ - def456: 1.2s SUCCESS              │ │
│  │                     │ │  │ - ghi789: 5.0s ERROR                │ │
│  └─────────────────────┘ │  └─────────────────────────────────────┘ │
└──────────────────────────┴──────────────────────────────────────────┘
```

## 데이터소스 설정

### Grafana 프로비저닝

```yaml
# config/grafana/provisioning/datasources/datasources.yml
apiVersion: 1

datasources:
  # Prometheus - 메트릭
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
    jsonData:
      timeInterval: 15s

  # Jaeger - 트레이스
  - name: Jaeger
    type: jaeger
    access: proxy
    url: http://jaeger:16686
    jsonData:
      tracesToLogs:
        datasourceUid: loki
        filterByTraceID: true
        filterBySpanID: true

  # Loki - 로그
  - name: Loki
    type: loki
    access: proxy
    url: http://loki:3100
    jsonData:
      derivedFields:
        - name: TraceID
          matcherRegex: '"trace_id":"([a-f0-9]+)"'
          url: '$${__value.raw}'
          datasourceUid: jaeger
```

## 핵심 패널 구성

### 1. 시스템 개요 패널

```json
{
  "title": "System Overview",
  "type": "stat",
  "targets": [
    {
      "expr": "sum(rate(http_requests_total[5m]))",
      "legendFormat": "Requests/sec"
    },
    {
      "expr": "sum(rate(http_requests_total{status=~'5..'}[5m])) / sum(rate(http_requests_total[5m])) * 100",
      "legendFormat": "Error Rate %"
    },
    {
      "expr": "sum(agent_tasks_active)",
      "legendFormat": "Active Tasks"
    }
  ]
}
```

### 2. 에이전트 성능 패널

```json
{
  "title": "Agent Performance",
  "type": "table",
  "targets": [
    {
      "expr": "sum by (agent_type) (rate(agent_tasks_total{success='true'}[5m])) / sum by (agent_type) (rate(agent_tasks_total[5m])) * 100",
      "legendFormat": "{{agent_type}} Success Rate"
    },
    {
      "expr": "histogram_quantile(0.95, sum by (agent_type, le) (rate(agent_task_duration_bucket[5m])))",
      "legendFormat": "{{agent_type}} P95 Latency"
    }
  ],
  "transformations": [
    {
      "id": "organize",
      "options": {
        "renameByName": {
          "agent_type": "Agent",
          "Value #A": "Success Rate (%)",
          "Value #B": "P95 Latency (ms)"
        }
      }
    }
  ]
}
```

### 3. 워크플로우 지표 패널

```json
{
  "title": "Workflow Metrics",
  "type": "timeseries",
  "targets": [
    {
      "expr": "histogram_quantile(0.50, sum(rate(workflow_duration_bucket[5m])) by (le))",
      "legendFormat": "P50"
    },
    {
      "expr": "histogram_quantile(0.95, sum(rate(workflow_duration_bucket[5m])) by (le))",
      "legendFormat": "P95"
    },
    {
      "expr": "histogram_quantile(0.99, sum(rate(workflow_duration_bucket[5m])) by (le))",
      "legendFormat": "P99"
    }
  ],
  "fieldConfig": {
    "defaults": {
      "unit": "s",
      "custom": {
        "drawStyle": "line",
        "fillOpacity": 10
      }
    }
  }
}
```

### 4. 에러 분석 패널

```json
{
  "title": "Error Analysis",
  "type": "piechart",
  "targets": [
    {
      "expr": "sum by (error_type) (increase(agent_errors_total[1h]))",
      "legendFormat": "{{error_type}}"
    }
  ],
  "options": {
    "legend": {
      "displayMode": "table",
      "placement": "right",
      "values": ["value", "percent"]
    }
  }
}
```

### 5. 트레이스 탐색 패널

```json
{
  "title": "Recent Traces",
  "type": "table",
  "datasource": "Jaeger",
  "targets": [
    {
      "queryType": "search",
      "service": "gateway",
      "operation": "start_workflow",
      "limit": 10
    }
  ],
  "transformations": [
    {
      "id": "extractFields",
      "options": {
        "source": "traces",
        "format": "json"
      }
    }
  ]
}
```

## 알람 설정

### 높은 에러율 알람

```yaml
# Grafana Alert Rule
apiVersion: 1

groups:
  - name: multi-agent-alerts
    folder: MAS Alerts
    interval: 1m
    rules:
      # 높은 에러율
      - uid: high-error-rate
        title: High Error Rate
        condition: B
        data:
          - refId: A
            datasourceUid: prometheus
            model:
              expr: |
                sum(rate(http_requests_total{status=~"5.."}[5m]))
                / sum(rate(http_requests_total[5m])) * 100
          - refId: B
            datasourceUid: __expr__
            model:
              type: threshold
              expression: A
              conditions:
                - evaluator:
                    type: gt
                    params: [5]  # 5% 이상
        for: 5m
        annotations:
          summary: Error rate is above 5%
          description: Current error rate is {{ $value }}%
        labels:
          severity: critical

      # 느린 응답 시간
      - uid: slow-response
        title: Slow Response Time
        condition: B
        data:
          - refId: A
            datasourceUid: prometheus
            model:
              expr: |
                histogram_quantile(0.95,
                  sum(rate(http_request_duration_bucket[5m])) by (le)
                )
          - refId: B
            datasourceUid: __expr__
            model:
              type: threshold
              expression: A
              conditions:
                - evaluator:
                    type: gt
                    params: [5]  # 5초 이상
        for: 5m
        annotations:
          summary: P95 response time is above 5s
        labels:
          severity: warning

      # Temporal 워크플로우 지연
      - uid: workflow-backlog
        title: Workflow Backlog Growing
        condition: B
        data:
          - refId: A
            datasourceUid: prometheus
            model:
              expr: temporal_workflow_task_queue_backlog_count
          - refId: B
            datasourceUid: __expr__
            model:
              type: threshold
              expression: A
              conditions:
                - evaluator:
                    type: gt
                    params: [100]
        for: 10m
        annotations:
          summary: Workflow backlog is growing
        labels:
          severity: warning
```

## 대시보드 JSON 템플릿

```json
{
  "dashboard": {
    "title": "Multi-Agent System Overview",
    "tags": ["mas", "agents", "monitoring"],
    "timezone": "browser",
    "panels": [
      {
        "id": 1,
        "title": "Request Rate",
        "type": "stat",
        "gridPos": {"h": 4, "w": 4, "x": 0, "y": 0},
        "targets": [
          {
            "expr": "sum(rate(http_requests_total[5m]))",
            "legendFormat": "req/s"
          }
        ],
        "options": {
          "colorMode": "value",
          "graphMode": "area"
        }
      },
      {
        "id": 2,
        "title": "Error Rate",
        "type": "stat",
        "gridPos": {"h": 4, "w": 4, "x": 4, "y": 0},
        "targets": [
          {
            "expr": "sum(rate(http_requests_total{status=~'5..'}[5m])) / sum(rate(http_requests_total[5m])) * 100",
            "legendFormat": "%"
          }
        ],
        "options": {
          "colorMode": "value",
          "thresholds": {
            "steps": [
              {"color": "green", "value": null},
              {"color": "yellow", "value": 1},
              {"color": "red", "value": 5}
            ]
          }
        }
      },
      {
        "id": 3,
        "title": "Agent Response Times",
        "type": "timeseries",
        "gridPos": {"h": 8, "w": 12, "x": 0, "y": 4},
        "targets": [
          {
            "expr": "histogram_quantile(0.95, sum by (agent_type, le) (rate(agent_task_duration_bucket[5m])))",
            "legendFormat": "{{agent_type}}"
          }
        ]
      },
      {
        "id": 4,
        "title": "Workflow Status",
        "type": "piechart",
        "gridPos": {"h": 8, "w": 6, "x": 12, "y": 4},
        "targets": [
          {
            "expr": "sum by (status) (increase(workflow_completions_total[1h]))",
            "legendFormat": "{{status}}"
          }
        ]
      }
    ],
    "refresh": "30s",
    "time": {
      "from": "now-1h",
      "to": "now"
    }
  }
}
```

## 접속 정보

| 서비스 | URL | 용도 |
|--------|-----|------|
| Grafana | http://localhost:3000 | 대시보드 |
| Prometheus | http://localhost:9090 | 메트릭 쿼리 |
| Jaeger | http://localhost:16686 | 트레이스 탐색 |

기본 Grafana 로그인: `admin` / `admin`
