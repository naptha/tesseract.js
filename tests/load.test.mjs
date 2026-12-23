import { IS_BROWSER } from './constants.mjs';

// The worker script is run directly (rather than within a worker) so the core can be replaced.
(IS_BROWSER ? describe.skip : describe)('load()', () => {
  it('should reject if the core fails to start', async () => {
    const { default: workerScript } = await import('../src/worker-script/index.js');
    workerScript.setAdapter({
      getCore: async () => () => Promise.reject(Error('core failed to start')),
    });

    const response = await new Promise((resolve) => {
      workerScript.dispatchHandlers({
        workerId: 'Worker-test',
        jobId: 'Job-test',
        action: 'load',
        payload: { options: {} },
      }, (packet) => {
        if (packet.status !== 'progress') resolve(packet);
      });
    });

    expect(response.status).to.be('reject');
    expect(response.data).to.contain('core failed to start');
  }).timeout(5000);
});
