import { IS_BROWSER } from './constants.mjs';

(IS_BROWSER ? describe.skip : describe)('Node corePath', () => {
  let require;
  let getCore;

  before(async () => {
    const { createRequire } = await import('module');
    require = createRequire(import.meta.url);
  });

  beforeEach(() => {
    // Each worker has its own cached core module.
    const loader = require.resolve('../src/worker-script/node/getCore.js');
    delete require.cache[loader];
    getCore = require(loader);
  });

  it('loads the specified core module', async () => {
    const corePath = require.resolve('tesseract.js-core/tesseract-core-simd-lstm');
    const core = await getCore(true, corePath, { progress: () => {} });
    expect(core).to.be(require(corePath));
  });

  [true, false].forEach((lstmOnly) => {
    it(`loads the matching build from a local directory (lstmOnly=${lstmOnly})`, async () => {
      const path = require('path');
      const detect = require('wasm-feature-detect');
      const corePath = path.dirname(require.resolve('tesseract.js-core'));
      let suffix = '';
      if (await detect.relaxedSimd()) suffix = '-relaxedsimd';
      else if (await detect.simd()) suffix = '-simd';
      const filename = `tesseract-core${suffix}${lstmOnly ? '-lstm' : ''}.wasm.js`;
      const core = await getCore(lstmOnly, corePath, { progress: () => {} });
      expect(core).to.be(require(path.join(corePath, filename)));
    });
  });
});
