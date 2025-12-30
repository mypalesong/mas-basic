---
sidebar_position: 1
---

# Multi-Agent System 소개

Multi-Agent System(MAS)은 여러 개의 독립적인 에이전트가 협력하여 복잡한 작업을 수행하는 분산 시스템입니다. 이 가이드에서는 FastAPI, OpenTelemetry, Temporal을 활용하여 관측 가능하고 확장 가능한 Multi-Agent System을 구축하는 방법을 다룹니다.

## 학습 목표

이 가이드를 통해 다음을 배우게 됩니다:

- **FastAPI 기반 Agent Service 설계**: RESTful API로 에이전트 서비스 구축
- **OpenTelemetry 연동**: 분산 트레이싱을 통한 시스템 관측성 확보
- **Temporal 워크플로우**: 내결함성 있는 워크플로우 오케스트레이션
- **통합 시스템 트레이스**: 전체 시스템의 흐름 추적 및 모니터링

## 시스템 개요

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Multi-Agent System                            │
├─────────────────────────────────────────────────────────────────────┤
│                                                                       │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐              │
│  │   Agent A   │◄──►│   Agent B   │◄──►│   Agent C   │              │
│  │  (FastAPI)  │    │  (FastAPI)  │    │  (FastAPI)  │              │
│  └──────┬──────┘    └──────┬──────┘    └──────┬──────┘              │
│         │                  │                  │                      │
│         └──────────────────┼──────────────────┘                      │
│                            │                                         │
│                   ┌────────▼────────┐                                │
│                   │    Temporal     │                                │
│                   │   (Workflow)    │                                │
│                   └────────┬────────┘                                │
│                            │                                         │
│         ┌──────────────────┼──────────────────┐                      │
│         │                  │                  │                      │
│  ┌──────▼──────┐    ┌──────▼──────┐    ┌──────▼──────┐              │
│  │   OTEL      │    │   Jaeger    │    │ Prometheus  │              │
│  │  Collector  │───►│   (Traces)  │    │  (Metrics)  │              │
│  └─────────────┘    └─────────────┘    └─────────────┘              │
│                                                                       │
└─────────────────────────────────────────────────────────────────────┘
```

## 기술 스택

| 기술 | 역할 | 버전 |
|------|------|------|
| FastAPI | Agent Service Framework | 0.109+ |
| OpenTelemetry | 분산 트레이싱 | 1.22+ |
| Temporal | 워크플로우 오케스트레이션 | 1.22+ |
| Jaeger | 트레이스 시각화 | 1.52+ |
| Prometheus | 메트릭 수집 | 2.48+ |
| Grafana | 대시보드 | 10.2+ |

## 사전 요구사항

- Python 3.11 이상
- Docker 및 Docker Compose
- 기본적인 RESTful API 이해
- 분산 시스템 기초 지식

## 다음 단계

1. [아키텍처 개요](/docs/architecture/overview) - 전체 시스템 아키텍처 이해
2. [FastAPI Agent 서비스](/docs/fastapi-agent/overview) - Agent 서비스 구축
3. [OpenTelemetry 연동](/docs/opentelemetry/overview) - 트레이싱 설정
4. [Temporal 워크플로우](/docs/temporal/overview) - 워크플로우 구현
5. [시스템 통합](/docs/integration/overview) - 전체 시스템 통합
