---
sidebar_position: 3
---

# 에러 처리

Temporal 워크플로우에서의 에러 처리 및 재시도 전략을 설명합니다.

## 재시도 정책

### 기본 재시도 설정

```python
from datetime import timedelta
from temporalio import workflow
from temporalio.common import RetryPolicy

@workflow.defn
class RetryPolicyWorkflow:

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        result = await workflow.execute_activity(
            unreliable_activity,
            input_data,
            start_to_close_timeout=timedelta(minutes=5),
            retry_policy=RetryPolicy(
                # 최대 시도 횟수
                maximum_attempts=5,

                # 첫 재시도 전 대기 시간
                initial_interval=timedelta(seconds=1),

                # 최대 대기 시간
                maximum_interval=timedelta(minutes=1),

                # 대기 시간 증가율 (지수 백오프)
                backoff_coefficient=2.0,

                # 재시도하지 않을 예외 타입
                non_retryable_error_types=[
                    "ValidationError",
                    "AuthenticationError"
                ]
            )
        )
        return result
```

### 조건부 재시도

```python
from temporalio import activity
from temporalio.exceptions import ApplicationError

@activity.defn
async def conditional_retry_activity(data: dict) -> dict:
    try:
        result = await process_data(data)
        return result

    except TransientError as e:
        # 일시적 오류 - 재시도 허용
        raise ApplicationError(
            str(e),
            type="TransientError",
            non_retryable=False
        )

    except PermanentError as e:
        # 영구적 오류 - 재시도 불가
        raise ApplicationError(
            str(e),
            type="PermanentError",
            non_retryable=True
        )

    except RateLimitError as e:
        # Rate limit - 재시도 허용하되 지연
        activity.heartbeat(f"Rate limited, will retry: {e}")
        raise ApplicationError(
            str(e),
            type="RateLimitError",
            non_retryable=False
        )
```

## 타임아웃 설정

### 다양한 타임아웃 유형

```python
from datetime import timedelta
from temporalio import workflow

@workflow.defn
class TimeoutWorkflow:

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        result = await workflow.execute_activity(
            long_running_activity,
            input_data,

            # 스케줄-시작 타임아웃: 큐에서 대기하는 최대 시간
            schedule_to_start_timeout=timedelta(minutes=5),

            # 시작-종료 타임아웃: 실행 최대 시간
            start_to_close_timeout=timedelta(minutes=30),

            # 스케줄-종료 타임아웃: 전체 최대 시간
            schedule_to_close_timeout=timedelta(hours=1),

            # 하트비트 타임아웃: 하트비트 없이 대기하는 최대 시간
            heartbeat_timeout=timedelta(minutes=1)
        )
        return result
```

### 하트비트를 통한 진행 상황 보고

```python
@activity.defn
async def long_running_with_heartbeat(items: list[dict]) -> list[dict]:
    results = []

    for i, item in enumerate(items):
        # 진행 상황 보고
        activity.heartbeat(f"Processing item {i+1}/{len(items)}")

        result = await process_item(item)
        results.append(result)

    return results
```

## 에러 유형별 처리

### 워크플로우 내 예외 처리

```python
from temporalio import workflow
from temporalio.exceptions import ActivityError, ApplicationError

@workflow.defn
class ErrorHandlingWorkflow:

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        try:
            result = await workflow.execute_activity(
                risky_activity,
                input_data,
                start_to_close_timeout=timedelta(minutes=5)
            )
            return result

        except ActivityError as e:
            workflow.logger.error(f"Activity failed: {e.cause}")

            # 원인에 따른 처리
            if isinstance(e.cause, ApplicationError):
                if e.cause.type == "ValidationError":
                    # 검증 오류 - 대체 로직 실행
                    return await self._handle_validation_error(input_data)

                elif e.cause.type == "ExternalServiceError":
                    # 외부 서비스 오류 - 폴백 실행
                    return await self._fallback_processing(input_data)

            # 기타 오류 - 재발생
            raise

    async def _handle_validation_error(self, data: dict) -> dict:
        # 데이터 정제 후 재시도
        cleaned_data = await workflow.execute_activity(
            clean_data_activity,
            data,
            start_to_close_timeout=timedelta(minutes=2)
        )

        return await workflow.execute_activity(
            risky_activity,
            cleaned_data,
            start_to_close_timeout=timedelta(minutes=5)
        )

    async def _fallback_processing(self, data: dict) -> dict:
        # 대체 서비스 사용
        return await workflow.execute_activity(
            fallback_activity,
            data,
            start_to_close_timeout=timedelta(minutes=5)
        )
```

## 취소 처리

### 워크플로우 취소

```python
@workflow.defn
class CancellableWorkflow:

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        try:
            # 장기 실행 작업
            result = await workflow.execute_activity(
                long_activity,
                input_data,
                start_to_close_timeout=timedelta(hours=1),
                cancellation_type=workflow.ActivityCancellationType.WAIT_CANCELLATION_COMPLETED
            )
            return result

        except asyncio.CancelledError:
            workflow.logger.info("Workflow cancelled, running cleanup...")

            # 정리 작업 실행
            await workflow.execute_activity(
                cleanup_activity,
                input_data,
                start_to_close_timeout=timedelta(minutes=5)
            )

            raise  # 취소 전파
```

### 클라이언트에서 취소

```python
async def cancel_workflow(workflow_id: str, reason: str):
    client = await get_temporal_client()
    handle = client.get_workflow_handle(workflow_id)

    await handle.cancel()
    print(f"Workflow {workflow_id} cancelled: {reason}")
```

## 실패 전략

### 부분 실패 허용

```python
from dataclasses import dataclass
from typing import Optional

@dataclass
class ProcessingResult:
    success: bool
    data: Optional[dict] = None
    error: Optional[str] = None

@workflow.defn
class PartialFailureWorkflow:

    @workflow.run
    async def run(self, items: list[dict]) -> dict:
        results = []
        failures = []

        for item in items:
            try:
                result = await workflow.execute_activity(
                    process_item_activity,
                    item,
                    start_to_close_timeout=timedelta(minutes=5),
                    retry_policy=RetryPolicy(maximum_attempts=2)
                )
                results.append(ProcessingResult(success=True, data=result))

            except ActivityError as e:
                # 개별 실패 기록하고 계속 진행
                workflow.logger.warning(f"Failed to process item: {e}")
                failures.append(ProcessingResult(
                    success=False,
                    error=str(e.cause)
                ))

        # 결과 집계
        success_count = len([r for r in results if r.success])
        failure_count = len(failures)

        return {
            "total": len(items),
            "success": success_count,
            "failures": failure_count,
            "results": results,
            "failure_details": failures
        }
```

## 데드 레터 큐

```python
@workflow.defn
class DeadLetterWorkflow:
    """실패한 작업을 DLQ로 전송"""

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        try:
            result = await workflow.execute_activity(
                process_activity,
                input_data,
                start_to_close_timeout=timedelta(minutes=5),
                retry_policy=RetryPolicy(maximum_attempts=3)
            )
            return result

        except ActivityError:
            # 모든 재시도 실패 후 DLQ로 전송
            await workflow.execute_activity(
                send_to_dlq_activity,
                {
                    "original_input": input_data,
                    "workflow_id": workflow.info().workflow_id,
                    "error": "All retry attempts exhausted"
                },
                start_to_close_timeout=timedelta(minutes=1)
            )

            return {
                "status": "failed",
                "message": "Sent to dead letter queue for manual processing"
            }
```

## 알림 및 모니터링

```python
@activity.defn
async def notify_on_failure(error_info: dict):
    """실패 시 알림 전송"""
    # Slack, Email, PagerDuty 등으로 알림
    await send_slack_notification(
        channel="#alerts",
        message=f"Workflow failed: {error_info}"
    )

@workflow.defn
class MonitoredWorkflow:

    @workflow.run
    async def run(self, input_data: dict) -> dict:
        try:
            return await self._execute_main_logic(input_data)

        except Exception as e:
            # 실패 시 알림 전송
            await workflow.execute_activity(
                notify_on_failure,
                {
                    "workflow_id": workflow.info().workflow_id,
                    "error": str(e),
                    "input": input_data
                },
                start_to_close_timeout=timedelta(seconds=30)
            )
            raise
```
