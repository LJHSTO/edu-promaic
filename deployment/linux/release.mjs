// This file is installed outside the release tree and owned by the operator.
// The public key also lives outside the release. Never put a signing key there.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { basename, join, relative, resolve, sep } from 'node:path';
import { lstatSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const manifest = 'release-manifest.json';
const signature = 'release-manifest.sig';
const names = new Set([manifest, signature]);

function ensure(ok, message) {
  if (!ok) throw new Error(message);
}

export function generatePair(file) {
  const keys = generateKeyPairSync('ed25519');
  const privateKey = keys.privateKey.export({ type: 'pkcs8', format: 'pem' });
  writeFileSync(file, privateKey, { mode: 0o600, flag: 'wx' });
  writeFileSync(file + '.pub', keys.publicKey.export({ type: 'spki', format: 'pem' }), { mode: 0o644, flag: 'wx' });
}

function inventory(root, dir = root) {
  const items = [];
  for (const name of readdirSync(dir).sort()) {
    if (dir === root && names.has(name)) continue;
    const absolute = join(dir, name);
    const stat = lstatSync(absolute);
    if (stat.isDirectory()) items.push(...inventory(root, absolute));
    else {
      ensure(stat.isFile() && stat.nlink === 1, '发布目录含链接或特殊文件。');
      const path = relative(root, absolute).split(sep).join('/');
      items.push({ path, size: stat.size, sha256: createHash('sha256').update(readFileSync(absolute)).digest('hex') });
    }
  }
  return items;
}

export function signTree(path, keyPath, commit) {
  const root = realpathSync(path);
  ensure(/^[0-9a-f]{40}$/.test(commit), '请填写完整的 Git 版本号。');
  ensure(relative(root, realpathSync(keyPath)).startsWith('..' + sep), '签名密钥必须放在发布目录之外。');
  const privateKey = createPrivateKey(readFileSync(keyPath));
  ensure(privateKey.asymmetricKeyType === 'ed25519', '发布密钥类型有误。');
  const files = inventory(root);
  ensure(files.length > 0, '发布目录为空。');
  const data = JSON.stringify({ version: 1, commit, files }) + '\n';
  const proof = sign(null, Buffer.from(data), privateKey);
  writeFileSync(join(root, manifest), data, { flag: 'wx' });
  writeFileSync(join(root, signature), proof.toString('base64') + '\n', { flag: 'wx' });
  return { commit, count: files.length };
}

export function verifyTree(path, keyPath, expected) {
  const root = realpathSync(path);
  const publicKey = createPublicKey(readFileSync(keyPath));
  for (const name of names) ensure(lstatSync(join(root, name)).isFile(), '缺少发布签名或清单。');
  const data = readFileSync(join(root, manifest));
  const proof = Buffer.from(readFileSync(join(root, signature), 'utf8').trim(), 'base64');
  ensure(publicKey.asymmetricKeyType === 'ed25519' && verify(null, data, publicKey, proof), '发布清单签名无效。');
  const record = JSON.parse(data);
  const { commit, files, version } = record;
  ensure(version === 1 && commit === (expected ?? basename(root)), '发布版本与目标不符。');
  ensure(JSON.stringify(files) === JSON.stringify(inventory(root)), '发布文件完整性校验失败。');
  return { commit, count: files.length, verified: true };
}

function main([operation, path, keyPath, commit]) {
  if (operation === 'keygen') return generatePair(path);
  if (operation === 'sign') return console.log(JSON.stringify(signTree(path, keyPath, commit)));
  if (operation === 'verify') return console.log(JSON.stringify(verifyTree(path, keyPath, commit)));
  throw new Error('请选择 keygen、sign 或 verify。');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
