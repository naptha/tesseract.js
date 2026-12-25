import {
  SIMPLE_TEXT, CHINESE_TEXT, IMAGE_PATH, IS_BROWSER, TIMEOUT, OPTIONS,
} from './constants.mjs';

(IS_BROWSER ? describe.skip : describe)('model cache scoping by langPath (Node.js only)', () => {
  let http;
  let os;
  let path;
  let zlib;
  let server;
  let baseUrl;
  let hits;
  let tmpDirs;
  let nodeCache;
  let browserCache;
  let workerScript;

  const cleanupCacheFiles = (prefix) => {
    fs.readdirSync('.')
      .filter((name) => name.startsWith(prefix) && name.endsWith('.traineddata'))
      .forEach((name) => fs.unlinkSync(name));
  };

  before(async () => {
    http = await import('http');
    os = await import('os');
    path = await import('path');
    zlib = await import('zlib');
    nodeCache = (await import('../src/worker-script/node/cache.js')).default;
    browserCache = (await import('../src/worker-script/browser/cache.js')).default;
    workerScript = (await import('../src/worker-script/index.js')).default;

    const chiDataGz = zlib.gzipSync(fs.readFileSync('tests/assets/traineddata/chi_tra.traineddata'));
    const engDataGz = zlib.gzipSync(fs.readFileSync('tests/assets/traineddata/eng.traineddata'));

    hits = { a: 0, b: 0 };
    tmpDirs = [];

    server = http.createServer((req, res) => {
      if (req.url === '/source-a/cachetest.traineddata.gz') {
        hits.a += 1;
        res.writeHead(200, { 'Content-Type': 'application/gzip' });
        res.end(chiDataGz);
      } else if (req.url === '/source-b/cachetest.traineddata.gz') {
        hits.b += 1;
        res.writeHead(200, { 'Content-Type': 'application/gzip' });
        res.end(engDataGz);
      } else {
        res.writeHead(404);
        res.end();
      }
    });

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterEach(() => {
    cleanupCacheFiles('cachetest');
  });

  after(async () => {
    cleanupCacheFiles('cachetest');
    tmpDirs.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }
  });

  it('should not reuse cached model from a different remote langPath', async () => {
    hits.a = 0;
    hits.b = 0;

    const workerA = await Tesseract.createWorker('cachetest', 1, {
      corePath: OPTIONS.corePath,
      langPath: `${baseUrl}/source-a`,
    });
    const { data: { text: textA } } = await workerA.recognize(`${IMAGE_PATH}/chinese.png`);
    await workerA.terminate();
    expect(hits.a).to.be(1);
    expect(hits.b).to.be(0);
    expect(textA).to.be(CHINESE_TEXT);

    const workerB = await Tesseract.createWorker('cachetest', 1, {
      corePath: OPTIONS.corePath,
      langPath: `${baseUrl}/source-b`,
    });
    const { data: { text: textB } } = await workerB.recognize(`${IMAGE_PATH}/simple.png`);
    await workerB.terminate();
    expect(hits.b).to.be(1);
    expect(textB).to.be(SIMPLE_TEXT);

    // Trailing slash in langPath should hit the same cache entry as without it
    const workerACached = await Tesseract.createWorker('cachetest', 1, {
      corePath: OPTIONS.corePath,
      langPath: `${baseUrl}/source-a/`,
    });
    const { data: { text: textACached } } = await workerACached.recognize(`${IMAGE_PATH}/chinese.png`);
    await workerACached.terminate();
    expect(hits.a).to.be(1);
    expect(textACached).to.be(CHINESE_TEXT);
  }).timeout(TIMEOUT);

  it('should not reuse cached model from a different local langPath', async () => {
    const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'tesseract-cache-a-'));
    const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'tesseract-cache-b-'));
    tmpDirs.push(dirA, dirB);

    fs.copyFileSync(
      'tests/assets/traineddata/chi_tra.traineddata',
      path.join(dirA, 'cachetestlocal.traineddata'),
    );
    fs.copyFileSync(
      'tests/assets/traineddata/eng.traineddata',
      path.join(dirB, 'cachetestlocal.traineddata'),
    );

    const workerA = await Tesseract.createWorker('cachetestlocal', 1, {
      corePath: OPTIONS.corePath,
      langPath: dirA,
      gzip: false,
    });
    const { data: { text: textA } } = await workerA.recognize(`${IMAGE_PATH}/chinese.png`);
    await workerA.terminate();
    expect(textA).to.be(CHINESE_TEXT);

    const workerB = await Tesseract.createWorker('cachetestlocal', 1, {
      corePath: OPTIONS.corePath,
      langPath: dirB,
      gzip: false,
    });
    const { data: { text: textB } } = await workerB.recognize(`${IMAGE_PATH}/simple.png`);
    await workerB.terminate();
    expect(textB).to.be(SIMPLE_TEXT);
  }).timeout(TIMEOUT);

  it('should preserve direct cachePath lookup when cachePath is explicit', async () => {
    hits.a = 0;
    const explicitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesseract-cache-explicit-'));
    tmpDirs.push(explicitDir);

    fs.copyFileSync(
      'tests/assets/traineddata/eng.traineddata',
      path.join(explicitDir, 'cachetest.traineddata'),
    );

    const worker = await Tesseract.createWorker('cachetest', 1, {
      corePath: OPTIONS.corePath,
      cachePath: explicitDir,
      langPath: `${baseUrl}/source-a`,
    });
    const { data: { text } } = await worker.recognize(`${IMAGE_PATH}/simple.png`);
    await worker.terminate();
    expect(hits.a).to.be(0);
    expect(text).to.be(SIMPLE_TEXT);
  }).timeout(TIMEOUT);

  it('should scope default cache paths by langPath in both node and browser cache adapters', () => {
    const fast = 'https://tessdata.projectnaptha.com/4.0.0_fast';
    const best = 'https://tessdata.projectnaptha.com/4.0.0_best';
    const defaultLstm = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int';
    const defaultLegacy = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0';

    // Node adapter
    const nodeFast = nodeCache.getCachePath('eng', undefined, fast);
    const nodeFastSlash = nodeCache.getCachePath('eng', undefined, `${fast}/`);
    const nodeBest = nodeCache.getCachePath('eng', undefined, best);
    const nodeDefaultLstm = nodeCache.getCachePath('eng', undefined, defaultLstm);
    const nodeDefaultLegacy = nodeCache.getCachePath('eng', undefined, defaultLegacy);

    expect(nodeFast).to.match(/^\.\/eng-[0-9a-f]{16}\.traineddata$/);
    expect(nodeFast).to.be(nodeFastSlash);
    expect(nodeFast).not.to.be(nodeBest);
    expect(nodeDefaultLstm).not.to.be(nodeDefaultLegacy);
    expect(nodeCache.getCachePath('eng', './custom', fast)).to.be('./custom/eng.traineddata');

    // Equivalent local paths normalize to the same cache key in Node
    const localRel = nodeCache.getCachePath('eng', undefined, './tests/assets/traineddata');
    const localSlash = nodeCache.getCachePath('eng', undefined, 'tests/assets/traineddata/');
    const localAbs = nodeCache.getCachePath('eng', undefined, path.resolve('tests/assets/traineddata'));
    expect(localRel).to.be(localSlash);
    expect(localRel).to.be(localAbs);

    // Browser adapter
    expect(browserCache.getCachePath('eng', undefined, fast)).to.be(`${fast}/eng.traineddata`);
    expect(browserCache.getCachePath('eng', undefined, `${fast}/`)).to.be(`${fast}/eng.traineddata`);
    expect(browserCache.getCachePath('eng', undefined, best)).to.be(`${best}/eng.traineddata`);
    expect(browserCache.getCachePath('eng', undefined, defaultLstm))
      .not.to.be(browserCache.getCachePath('eng', undefined, defaultLegacy));
    expect(browserCache.getCachePath('eng', './custom', fast)).to.be('./custom/eng.traineddata');
  });

  it('should separate default lstmOnly cache entries and delete scoped key on failed init', async () => {
    const store = new Map();
    const fetchedUrls = [];
    const deletedKeys = [];

    const mockCore = () => Promise.resolve({
      FS: {
        mkdir: () => {},
        writeFile: () => {},
        readFile: () => '',
      },
      TessBaseAPI: class {
        // eslint-disable-next-line class-methods-use-this
        Init() { return -1; }

        // eslint-disable-next-line class-methods-use-this
        End() {}
      },
    });

    workerScript.setAdapter({
      getCore: async () => mockCore,
      gunzip: (data) => data,
      fetch: async (url) => {
        fetchedUrls.push(url);
        const bytes = new Uint8Array([1, 2, 3, fetchedUrls.length]);
        return { ok: true, arrayBuffer: async () => bytes.buffer };
      },
      readCache: async (key) => store.get(key),
      writeCache: async (key, data) => { store.set(key, data); },
      deleteCache: async (key) => {
        deletedKeys.push(key);
        store.delete(key);
      },
      getCachePath: browserCache.getCachePath,
    });

    const dispatch = (action, payload) => new Promise((resolve, reject) => {
      let settled = false;
      workerScript.dispatchHandlers(
        {
          workerId: 'Worker-test',
          jobId: `Job-${action}`,
          action,
          payload,
        },
        (msg) => {
          if (settled) return;
          if (msg.status === 'resolve') {
            settled = true;
            resolve(msg.data);
          } else if (msg.status === 'reject') {
            settled = true;
            reject(msg.data);
          }
        },
      );
    });

    await dispatch('load', { options: { lstmOnly: true, logging: false } });

    // Default LSTM-only vs default Legacy should not share cache keys
    await dispatch('loadLanguage', { langs: 'eng', options: { lstmOnly: true, gzip: true } });
    await dispatch('loadLanguage', { langs: 'eng', options: { lstmOnly: false, gzip: true } });

    const defaultLstmKey = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata';
    const defaultLegacyKey = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0/eng.traineddata';

    expect(fetchedUrls).to.eql([
      'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
      'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz',
    ]);
    expect(store.has(defaultLstmKey)).to.be(true);
    expect(store.has(defaultLegacyKey)).to.be(true);

    // Failed initialize should delete the langPath-scoped cache entry for the last load
    let initErr;
    try {
      await dispatch('initialize', { langs: 'eng', oem: 0 });
    } catch (err) {
      initErr = err;
    }
    expect(initErr).to.be('initialization failed');
    expect(deletedKeys).to.eql([defaultLegacyKey]);
    expect(store.has(defaultLegacyKey)).to.be(false);
    expect(store.has(defaultLstmKey)).to.be(true);
  });
});
