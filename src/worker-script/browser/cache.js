'use strict';

const { set, get, del } = require('idb-keyval');

const getCachePath = (lang, cachePath, langPath) => {
  if (cachePath) {
    return `${cachePath}/${lang}.traineddata`;
  }
  if (!langPath) {
    return `./${lang}.traineddata`;
  }
  return `${langPath.replace(/\/+$/, '')}/${lang}.traineddata`;
};

module.exports = {
  readCache: get,
  writeCache: set,
  deleteCache: del,
  checkCache: (path) => (
    get(path).then((v) => typeof v !== 'undefined')
  ),
  getCachePath,
};
