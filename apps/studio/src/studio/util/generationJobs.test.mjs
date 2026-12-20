import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activeGenerationQueueCount,
  appendGenerationQueueTask,
  canRetryGenerationQueueTask,
  findDuplicateActiveGenerationTask,
  generationErrorMessage,
  generationTaskFingerprint,
  queueStatusFromServerJob,
  retryGenerationQueueTask,
  upsertRemoteGenerationJobTask
} from './generationJobs.js';
import {
  isInsufficientBalanceError,
  isSingleGatewayProxyMode,
  resolveAllowedStudioHostPath
} from './hostBridge.js';

test('generationTaskFingerprint and duplicate detection distinguish active tasks accurately', () => {
  const fpA = generationTaskFingerprint({
    sessionId: 'sess-1',
    mode: 'image',
    model: 'gpt-image-2',
    prompt: 'frosted prism',
    size: '1024x1024',
    count: 1
  });
  const fpB = generationTaskFingerprint({
    sessionId: 'sess-1',
    mode: 'image',
    model: 'gpt-image-2',
    prompt: 'frosted prism',
    size: '1024x1024',
    count: 2
  });
  assert.ok(fpA && fpB && fpA !== fpB);

  const q1 = appendGenerationQueueTask([], { id: 't1', status: 'queued', fingerprint: fpA });
  assert.equal(activeGenerationQueueCount(q1), 1);
  assert.equal(findDuplicateActiveGenerationTask(q1, fpA)?.id, 't1');
  assert.equal(findDuplicateActiveGenerationTask(q1, fpB), null);
});

test('upsertRemoteGenerationJobTask maps server statuses and respects local cancellation', () => {
  const activeQueue = upsertRemoteGenerationJobTask([], {
    id: 'srv-1',
    status: 'upstream',
    prompt: 'cloud temple',
    model: 'gpt-image-2',
    resultUrls: []
  });
  assert.equal(activeQueue.length, 1);
  assert.equal(activeQueue[0].status, 'running');

  const canceledQueue = [{ id: 'remote-srv-1', serverJobId: 'srv-1', status: 'canceled' }];
  const afterStaleUpdate = upsertRemoteGenerationJobTask(canceledQueue, {
    id: 'srv-1',
    status: 'upstream',
    prompt: 'cloud temple'
  });
  assert.equal(afterStaleUpdate[0].status, 'canceled');
  assert.equal(queueStatusFromServerJob({ status: 'succeeded' }), 'done');
});

test('failed remote gateway jobs with prompt and params can be retried cleanly without mutating old job IDs', () => {
  const initialQueue = upsertRemoteGenerationJobTask([], {
    id: 'srv-fail-1',
    status: 'failed',
    mode: 'image',
    prompt: 'sunlit glass teapot',
    model: 'gpt-image-2',
    size: '1024x1024',
    error: { status: 500, message: 'upstream error' }
  });
  const failedItem = initialQueue[0];
  assert.equal(failedItem.id, 'remote-srv-fail-1');
  assert.equal(canRetryGenerationQueueTask(failedItem), true);

  const retry = retryGenerationQueueTask(initialQueue, failedItem.id, {
    createId: () => 'local-retry-1',
    now: 123456
  });
  assert.equal(retry.blocked, false);
  assert.equal(retry.retryTask.id, 'local-retry-1');
  assert.equal(retry.retryTask.remote, false);
  assert.equal(retry.retryTask.serverJobId, '');
  assert.equal(retry.retryTask.status, 'queued');
  assert.equal(retry.retryTask.prompt, 'sunlit glass teapot');
  // Old item object is never mutated
  assert.equal(failedItem.id, 'remote-srv-fail-1');
  assert.equal(failedItem.serverJobId, 'srv-fail-1');
});

test('generationErrorMessage scrubs internal ops jargon and hostBridge validates navigation and single-gateway state', () => {
  const queueMsg = generationErrorMessage({ code: 'SERVICE_QUEUE_UNAVAILABLE', message: 'SERVICE_QUEUE_UNAVAILABLE' });
  assert.ok(!queueMsg.includes('/studio-api/generation-jobs'));
  assert.ok(!queueMsg.includes('history/session'));

  const originMsg = generationErrorMessage({ message: 'origin_not_allowed' });
  assert.ok(!originMsg.includes('STUDIO_ALLOWED_ORIGINS'));
  assert.ok(!originMsg.includes('history/session'));

  assert.equal(resolveAllowedStudioHostPath('/keys?action=create'), '/keys?action=create');
  assert.equal(resolveAllowedStudioHostPath('/purchase'), '/purchase');
  assert.equal(resolveAllowedStudioHostPath('/admin/users'), null);
  assert.equal(resolveAllowedStudioHostPath('//evil.test/keys'), null);

  assert.equal(isInsufficientBalanceError({ status: 402 }), true);
  assert.equal(isInsufficientBalanceError(null, '当前账号余额或额度不足，生成已停止。'), true);
  assert.equal(isInsufficientBalanceError({ status: 500 }, '上游服务暂时不可用'), false);

  assert.equal(isSingleGatewayProxyMode([{ id: 'p1', apiKeySource: 'gateway', manualGatewayBaseUrl: '' }], null, true), true);
  assert.equal(isSingleGatewayProxyMode([
    { id: 'p1', apiKeySource: 'gateway', manualGatewayBaseUrl: '' },
    { id: 'p2', apiKeySource: 'manual', manualGatewayBaseUrl: 'https://api.example.com/v1' }
  ], null, true), false);
});
