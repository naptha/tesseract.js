'use strict';

const { simd, relaxedSimd } = require('wasm-feature-detect');
const path = require('path');

let TesseractCore = null;
module.exports = async (lstmOnly, corePath, res) => {
  if (TesseractCore === null) {
    const statusText = 'loading tesseract core';

    res.progress({ status: statusText, progress: 0 });
    if (corePath && path.extname(corePath) === '.js') {
      // eslint-disable-next-line import/no-dynamic-require
      TesseractCore = require(path.resolve(corePath));
    } else {
      const relaxedSimdSupport = await relaxedSimd();
      const simdSupport = !relaxedSimdSupport && await simd();
      if (corePath) {
        let suffix = '';
        if (relaxedSimdSupport) suffix = '-relaxedsimd';
        else if (simdSupport) suffix = '-simd';
        const filename = `tesseract-core${suffix}${lstmOnly ? '-lstm' : ''}.wasm.js`;
        // eslint-disable-next-line import/no-dynamic-require
        TesseractCore = require(path.resolve(corePath, filename));
      } else if (relaxedSimdSupport) {
        TesseractCore = require('tesseract.js-core/tesseract-core-relaxedsimd');
      } else if (simdSupport) {
        TesseractCore = require('tesseract.js-core/tesseract-core-simd');
      } else {
        TesseractCore = require('tesseract.js-core/tesseract-core');
      }
    }
    res.progress({ status: statusText, progress: 1 });
  }
  return TesseractCore;
};
