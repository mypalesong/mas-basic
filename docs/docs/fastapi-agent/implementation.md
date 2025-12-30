---
sidebar_position: 2
---

# 에이전트 구현

FastAPI 기반 에이전트의 핵심 로직 구현 방법을 설명합니다.

## 베이스 에이전트 클래스

모든 에이전트가 상속할 기본 추상 클래스를 정의합니다:

```python
# app/core/base.py
from abc import ABC, abstractmethod
from typing import TypeVar, Generic, Any
from pydantic import BaseModel
from datetime import datetime
import structlog

T = TypeVar('T')
R = TypeVar('R')

logger = structlog.get_logger()

class AgentCapability(BaseModel):
    name: str
    description: str
    input_schema: dict
    output_schema: dict

class AgentMetadata(BaseModel):
    agent_id: str
    name: str
    version: str
    capabilities: list[AgentCapability]

class BaseAgent(ABC, Generic[T, R]):
    """모든 에이전트의 기본 클래스"""

    def __init__(self, agent_id: str):
        self.agent_id = agent_id
        self.logger = logger.bind(agent_id=agent_id)

    @property
    @abstractmethod
    def metadata(self) -> AgentMetadata:
        """에이전트 메타데이터 반환"""
        pass

    @abstractmethod
    async def process(self, input_data: T) -> R:
        """핵심 처리 로직 - 서브클래스에서 구현"""
        pass

    async def execute(self, input_data: T) -> R:
        """실행 래퍼 - 로깅, 메트릭 등 공통 로직 포함"""
        start_time = datetime.utcnow()
        self.logger.info(
            "agent_execution_started",
            input_type=type(input_data).__name__
        )

        try:
            result = await self.process(input_data)
            duration = (datetime.utcnow() - start_time).total_seconds()

            self.logger.info(
                "agent_execution_completed",
                duration_seconds=duration
            )
            return result

        except Exception as e:
            self.logger.error(
                "agent_execution_failed",
                error=str(e),
                exc_info=True
            )
            raise

    async def validate_input(self, input_data: T) -> bool:
        """입력 데이터 검증"""
        return True

    async def pre_process(self, input_data: T) -> T:
        """전처리 훅"""
        return input_data

    async def post_process(self, result: R) -> R:
        """후처리 훅"""
        return result
```

## Research Agent 구현

웹 검색을 수행하는 Research Agent 예제:

```python
# app/core/agents/research.py
from typing import Optional
from pydantic import BaseModel
import httpx

from app.core.base import BaseAgent, AgentMetadata, AgentCapability

class SearchQuery(BaseModel):
    query: str
    max_results: int = 10
    sources: list[str] = ["web"]

class SearchResult(BaseModel):
    items: list[dict]
    total_count: int
    query: str
    sources_searched: list[str]

class ResearchAgent(BaseAgent[SearchQuery, SearchResult]):
    """웹 검색 및 정보 수집 에이전트"""

    def __init__(self, agent_id: str, search_api_key: str):
        super().__init__(agent_id)
        self.search_api_key = search_api_key

    @property
    def metadata(self) -> AgentMetadata:
        return AgentMetadata(
            agent_id=self.agent_id,
            name="Research Agent",
            version="1.0.0",
            capabilities=[
                AgentCapability(
                    name="web_search",
                    description="웹에서 정보 검색",
                    input_schema=SearchQuery.model_json_schema(),
                    output_schema=SearchResult.model_json_schema()
                )
            ]
        )

    async def process(self, input_data: SearchQuery) -> SearchResult:
        results = []

        for source in input_data.sources:
            if source == "web":
                web_results = await self._search_web(input_data.query)
                results.extend(web_results)
            elif source == "academic":
                academic_results = await self._search_academic(input_data.query)
                results.extend(academic_results)

        return SearchResult(
            items=results[:input_data.max_results],
            total_count=len(results),
            query=input_data.query,
            sources_searched=input_data.sources
        )

    async def _search_web(self, query: str) -> list[dict]:
        """웹 검색 수행"""
        async with httpx.AsyncClient() as client:
            response = await client.get(
                "https://api.search.example.com/search",
                params={"q": query, "key": self.search_api_key},
                timeout=30.0
            )
            response.raise_for_status()
            return response.json().get("results", [])

    async def _search_academic(self, query: str) -> list[dict]:
        """학술 검색 수행"""
        # 학술 DB 검색 구현
        pass
```

## Analysis Agent 구현

데이터 분석을 수행하는 Analysis Agent:

```python
# app/core/agents/analysis.py
from pydantic import BaseModel
from typing import Any
import json

from app.core.base import BaseAgent, AgentMetadata, AgentCapability

class AnalysisInput(BaseModel):
    data: list[dict]
    analysis_type: str  # "summary", "sentiment", "extraction"
    options: dict = {}

class AnalysisOutput(BaseModel):
    analysis_type: str
    result: Any
    confidence: float
    metadata: dict

class AnalysisAgent(BaseAgent[AnalysisInput, AnalysisOutput]):
    """데이터 분석 에이전트"""

    def __init__(self, agent_id: str, model_endpoint: str):
        super().__init__(agent_id)
        self.model_endpoint = model_endpoint

    @property
    def metadata(self) -> AgentMetadata:
        return AgentMetadata(
            agent_id=self.agent_id,
            name="Analysis Agent",
            version="1.0.0",
            capabilities=[
                AgentCapability(
                    name="data_analysis",
                    description="데이터 분석 및 인사이트 추출",
                    input_schema=AnalysisInput.model_json_schema(),
                    output_schema=AnalysisOutput.model_json_schema()
                )
            ]
        )

    async def process(self, input_data: AnalysisInput) -> AnalysisOutput:
        if input_data.analysis_type == "summary":
            return await self._summarize(input_data.data)
        elif input_data.analysis_type == "sentiment":
            return await self._sentiment_analysis(input_data.data)
        elif input_data.analysis_type == "extraction":
            return await self._extract_entities(input_data.data)
        else:
            raise ValueError(f"Unknown analysis type: {input_data.analysis_type}")

    async def _summarize(self, data: list[dict]) -> AnalysisOutput:
        """데이터 요약"""
        # LLM 또는 요약 알고리즘 호출
        combined_text = "\n".join([
            item.get("content", "") for item in data
        ])

        summary = await self._call_llm(
            prompt=f"다음 내용을 요약해주세요:\n{combined_text}"
        )

        return AnalysisOutput(
            analysis_type="summary",
            result=summary,
            confidence=0.85,
            metadata={"input_length": len(combined_text)}
        )

    async def _sentiment_analysis(self, data: list[dict]) -> AnalysisOutput:
        """감성 분석"""
        sentiments = []
        for item in data:
            sentiment = await self._analyze_sentiment(item.get("content", ""))
            sentiments.append(sentiment)

        avg_sentiment = sum(s["score"] for s in sentiments) / len(sentiments)

        return AnalysisOutput(
            analysis_type="sentiment",
            result={
                "overall_sentiment": "positive" if avg_sentiment > 0 else "negative",
                "score": avg_sentiment,
                "details": sentiments
            },
            confidence=0.78,
            metadata={"analyzed_items": len(data)}
        )

    async def _extract_entities(self, data: list[dict]) -> AnalysisOutput:
        """엔티티 추출"""
        entities = []
        for item in data:
            extracted = await self._ner_extraction(item.get("content", ""))
            entities.extend(extracted)

        return AnalysisOutput(
            analysis_type="extraction",
            result={"entities": entities},
            confidence=0.82,
            metadata={"total_entities": len(entities)}
        )

    async def _call_llm(self, prompt: str) -> str:
        """LLM API 호출"""
        async with httpx.AsyncClient() as client:
            response = await client.post(
                self.model_endpoint,
                json={"prompt": prompt},
                timeout=60.0
            )
            return response.json()["text"]
```

## 에이전트 팩토리

에이전트 인스턴스 생성 및 관리:

```python
# app/core/factory.py
from typing import Type
from app.core.base import BaseAgent
from app.core.agents.research import ResearchAgent
from app.core.agents.analysis import AnalysisAgent
from app.config import get_settings

class AgentFactory:
    """에이전트 팩토리"""

    _registry: dict[str, Type[BaseAgent]] = {
        "research": ResearchAgent,
        "analysis": AnalysisAgent,
    }

    @classmethod
    def register(cls, name: str, agent_class: Type[BaseAgent]):
        """새 에이전트 타입 등록"""
        cls._registry[name] = agent_class

    @classmethod
    def create(cls, agent_type: str, agent_id: str, **kwargs) -> BaseAgent:
        """에이전트 인스턴스 생성"""
        if agent_type not in cls._registry:
            raise ValueError(f"Unknown agent type: {agent_type}")

        agent_class = cls._registry[agent_type]
        settings = get_settings()

        # 에이전트 타입별 설정 주입
        if agent_type == "research":
            kwargs.setdefault("search_api_key", settings.search_api_key)
        elif agent_type == "analysis":
            kwargs.setdefault("model_endpoint", settings.llm_endpoint)

        return agent_class(agent_id=agent_id, **kwargs)

    @classmethod
    def list_available(cls) -> list[str]:
        """사용 가능한 에이전트 타입 목록"""
        return list(cls._registry.keys())
```

## 에이전트 실행기

```python
# app/core/executor.py
from typing import Any
from app.core.base import BaseAgent
from app.core.factory import AgentFactory
from app.models.requests import TaskRequest
from opentelemetry import trace

tracer = trace.get_tracer(__name__)

class AgentExecutor:
    """에이전트 실행 관리"""

    def __init__(self, agent_type: str):
        self.agent_type = agent_type

    async def execute(self, request: TaskRequest) -> Any:
        with tracer.start_as_current_span(
            "agent_execute",
            attributes={
                "agent.type": self.agent_type,
                "task.id": request.task_id
            }
        ):
            # 에이전트 인스턴스 생성
            agent = AgentFactory.create(
                agent_type=self.agent_type,
                agent_id=f"{self.agent_type}-{request.task_id}"
            )

            # 입력 데이터 변환
            input_data = self._prepare_input(request)

            # 에이전트 실행
            result = await agent.execute(input_data)

            return result

    def _prepare_input(self, request: TaskRequest) -> Any:
        """요청을 에이전트 입력 형식으로 변환"""
        return {
            "query": request.query,
            **request.context
        }
```

## 다음 단계

- [예외 처리](./error-handling) - 에러 핸들링 전략
