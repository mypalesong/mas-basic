---
sidebar_position: 2
---

# 고급 패턴

Temporal에서 사용할 수 있는 고급 워크플로우 패턴을 설명합니다.

## 병렬 실행

### 여러 에이전트 동시 실행

```python
from datetime import timedelta
from temporalio import workflow
import asyncio

@workflow.defn
class ParallelAgentWorkflow:
    """에이전트 병렬 실행 워크플로우"""

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        # 여러 에이전트를 병렬로 실행
        research_task = workflow.execute_activity(
            research_activity,
            input_data,
            start_to_close_timeout=timedelta(minutes=5)
        )

        web_search_task = workflow.execute_activity(
            web_search_activity,
            input_data,
            start_to_close_timeout=timedelta(minutes=5)
        )

        database_search_task = workflow.execute_activity(
            database_search_activity,
            input_data,
            start_to_close_timeout=timedelta(minutes=5)
        )

        # 모든 작업 완료 대기
        research_result, web_result, db_result = await asyncio.gather(
            research_task,
            web_search_task,
            database_search_task
        )

        # 결과 병합
        combined_result = {
            "research": research_result,
            "web": web_result,
            "database": db_result
        }

        # 분석 에이전트로 전달
        final_result = await workflow.execute_activity(
            analysis_activity,
            combined_result,
            start_to_close_timeout=timedelta(minutes=10)
        )

        return final_result
```

### 동적 병렬 실행

```python
@workflow.defn
class DynamicParallelWorkflow:
    """동적 개수의 태스크 병렬 실행"""

    @workflow.run
    async def run(self, tasks: list[dict]) -> list[dict]:
        # 각 태스크를 병렬로 실행
        activities = [
            workflow.execute_activity(
                process_task_activity,
                task,
                start_to_close_timeout=timedelta(minutes=5)
            )
            for task in tasks
        ]

        # 모든 결과 수집
        results = await asyncio.gather(*activities)

        return list(results)
```

## 시그널 (Signal)

### 외부 이벤트 수신

```python
@workflow.defn
class SignalWorkflow:
    """시그널을 받아 처리하는 워크플로우"""

    def __init__(self):
        self._pending_approvals = []
        self._approved = False

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        # Step 1: 초기 분석
        analysis = await workflow.execute_activity(
            analyze_activity,
            input_data,
            start_to_close_timeout=timedelta(minutes=5)
        )

        # Step 2: 승인 대기
        workflow.logger.info("Waiting for approval signal...")
        await workflow.wait_condition(lambda: self._approved)

        # Step 3: 승인 후 처리
        result = await workflow.execute_activity(
            execute_approved_action,
            {**analysis, "approved_by": self._pending_approvals[-1]},
            start_to_close_timeout=timedelta(minutes=10)
        )

        return result

    @workflow.signal
    async def approve(self, approver: str):
        """승인 시그널 핸들러"""
        workflow.logger.info(f"Received approval from: {approver}")
        self._pending_approvals.append(approver)
        self._approved = True

    @workflow.signal
    async def reject(self, reason: str):
        """거절 시그널 - 워크플로우 취소"""
        workflow.logger.info(f"Workflow rejected: {reason}")
        raise workflow.CancelledError(f"Rejected: {reason}")
```

### 시그널 전송

```python
# 클라이언트에서 시그널 전송
async def send_approval(workflow_id: str, approver: str):
    client = await get_temporal_client()
    handle = client.get_workflow_handle(workflow_id)

    await handle.signal(SignalWorkflow.approve, approver)
    print(f"Approval signal sent to {workflow_id}")
```

## 쿼리 (Query)

### 워크플로우 상태 조회

```python
@workflow.defn
class QueryableWorkflow:
    """상태 조회 가능한 워크플로우"""

    def __init__(self):
        self._current_step = "initialized"
        self._progress = 0
        self._results = {}

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        self._current_step = "research"
        self._progress = 10

        research_result = await workflow.execute_activity(
            research_activity,
            input_data,
            start_to_close_timeout=timedelta(minutes=5)
        )
        self._results["research"] = research_result
        self._progress = 40

        self._current_step = "analysis"
        analysis_result = await workflow.execute_activity(
            analysis_activity,
            research_result,
            start_to_close_timeout=timedelta(minutes=5)
        )
        self._results["analysis"] = analysis_result
        self._progress = 80

        self._current_step = "completed"
        self._progress = 100

        return self._results

    @workflow.query
    def get_status(self) -> dict:
        """현재 상태 조회"""
        return {
            "step": self._current_step,
            "progress": self._progress,
            "results_count": len(self._results)
        }

    @workflow.query
    def get_results(self) -> dict:
        """현재까지 결과 조회"""
        return self._results
```

### 쿼리 실행

```python
async def query_workflow_status(workflow_id: str):
    client = await get_temporal_client()
    handle = client.get_workflow_handle(workflow_id)

    status = await handle.query(QueryableWorkflow.get_status)
    print(f"Workflow status: {status}")

    results = await handle.query(QueryableWorkflow.get_results)
    print(f"Current results: {results}")
```

## 차일드 워크플로우

### 워크플로우 계층 구성

```python
@workflow.defn
class ChildWorkflow:
    """차일드 워크플로우"""

    @workflow.run
    async def run(self, data: dict) -> dict:
        result = await workflow.execute_activity(
            process_activity,
            data,
            start_to_close_timeout=timedelta(minutes=5)
        )
        return result

@workflow.defn
class ParentWorkflow:
    """부모 워크플로우"""

    @workflow.run
    async def run(self, items: list[dict]) -> list[dict]:
        results = []

        for item in items:
            # 각 아이템에 대해 차일드 워크플로우 실행
            result = await workflow.execute_child_workflow(
                ChildWorkflow.run,
                item,
                id=f"child-{item['id']}",
                task_queue="child-task-queue"
            )
            results.append(result)

        return results
```

## Saga 패턴 (보상 트랜잭션)

```python
@workflow.defn
class SagaWorkflow:
    """Saga 패턴 - 보상 로직 포함"""

    @workflow.run
    async def run(self, order_data: dict) -> dict:
        compensations = []

        try:
            # Step 1: 재고 예약
            inventory_result = await workflow.execute_activity(
                reserve_inventory,
                order_data,
                start_to_close_timeout=timedelta(minutes=2)
            )
            compensations.append(("release_inventory", inventory_result))

            # Step 2: 결제 처리
            payment_result = await workflow.execute_activity(
                process_payment,
                order_data,
                start_to_close_timeout=timedelta(minutes=2)
            )
            compensations.append(("refund_payment", payment_result))

            # Step 3: 배송 예약
            shipping_result = await workflow.execute_activity(
                schedule_shipping,
                order_data,
                start_to_close_timeout=timedelta(minutes=2)
            )

            return {
                "status": "success",
                "inventory": inventory_result,
                "payment": payment_result,
                "shipping": shipping_result
            }

        except Exception as e:
            # 보상 트랜잭션 실행 (역순)
            workflow.logger.error(f"Error occurred, running compensations: {e}")

            for compensation_name, compensation_data in reversed(compensations):
                try:
                    await workflow.execute_activity(
                        globals()[f"{compensation_name}_activity"],
                        compensation_data,
                        start_to_close_timeout=timedelta(minutes=2)
                    )
                except Exception as comp_error:
                    workflow.logger.error(
                        f"Compensation {compensation_name} failed: {comp_error}"
                    )

            raise
```

## Continue As New

### 장기 실행 워크플로우

```python
@workflow.defn
class LongRunningWorkflow:
    """Continue-As-New를 사용한 장기 실행 워크플로우"""

    @workflow.run
    async def run(self, state: dict) -> dict:
        iteration = state.get("iteration", 0)
        processed = state.get("processed", 0)

        # 작업 처리
        for i in range(100):  # 배치로 처리
            await workflow.execute_activity(
                process_item_activity,
                {"iteration": iteration, "index": i},
                start_to_close_timeout=timedelta(minutes=1)
            )
            processed += 1

        # 완료 조건 확인
        if processed >= state.get("total_items", 1000):
            return {"status": "completed", "processed": processed}

        # Continue-As-New로 히스토리 리셋
        workflow.continue_as_new({
            **state,
            "iteration": iteration + 1,
            "processed": processed
        })
```

## 타이머 및 대기

```python
@workflow.defn
class TimerWorkflow:
    """타이머 사용 워크플로우"""

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        # 즉시 실행
        initial_result = await workflow.execute_activity(
            initial_check_activity,
            input_data,
            start_to_close_timeout=timedelta(minutes=5)
        )

        # 1시간 대기
        await asyncio.sleep(3600)

        # 후속 확인
        final_result = await workflow.execute_activity(
            follow_up_activity,
            initial_result,
            start_to_close_timeout=timedelta(minutes=5)
        )

        return final_result
```
