'use strict';

const crypto = require('crypto');
const path = require('path');
const util = require('util');
const fs = require('fs');
const isURL = require('is-url');

const isRemotePath = (p) => (
  isURL(p)
  || p.startsWith('moz-extension://')
  || p.startsWith('chrome-extension://')
  || p.startsWith('file://')
);

const getCachePath = (lang, cachePath, langPath) => {
  if (cachePath) {
    return `${cachePath}/${lang}.traineddata`;
  }
  if (!langPath) {
    return `./${lang}.traineddata`;
  }
  const normalizedLangPath = isRemotePath(langPath)
    ? langPath.replace(/\/+$/, '')
    : path.resolve(langPath);
  const hash = crypto.createHash('sha256')
    .update(normalizedLangPath)
    .digest('hex')
    .slice(0, 16);
  return `./${lang}-${hash}.traineddata`;
};

module.exports = {
  readCache: util.promisify(fs.readFile),
  writeCache: util.promisify(fs.writeFile),
  deleteCache: (filePath) => (
    util.promisify(fs.unlink)(filePath)
      .catch(() => {})
  ),
  checkCache: (filePath) => (
    util.promisify(fs.access)(filePath, fs.F_OK)
      .then((err) => (err === null))
      .catch(() => false)
  ),
  getCachePath,
};
