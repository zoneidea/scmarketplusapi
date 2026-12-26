const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
async function saveMemberImage(
  value,
  previous,
  {
    directory = process.env.MEMBER_IMAGE_DIRECTORY,
    baseUrl = process.env.MEMBER_IMAGE_BASE_URL,
  } = {}
) {
  if (!value || value === previous) return { url: value };
  if (!directory || !baseUrl || !/^https:\/\//.test(baseUrl))
    throw Object.assign(new Error('Image storage unavailable'), { statusCode: 503 });
  const encoded = value.replace(/^data:image\/(?:jpeg|png);base64,/, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length > 7 * 1024 * 1024)
    throw Object.assign(new Error('Invalid image'), { statusCode: 400 });
  const data = Buffer.from(encoded, 'base64');
  const ext = data.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    ? 'jpg'
    : data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? 'png'
    : null;
  if (!ext || data.length > 5 * 1024 * 1024 || data.toString('base64') !== encoded)
    throw Object.assign(new Error('Invalid image'), { statusCode: 400 });
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const name = randomUUID() + '.' + ext;
  const file = path.join(directory, name);
  await fs.writeFile(file, data, { flag: 'wx', mode: 0o600 });
  return { url: baseUrl.replace(/\/$/, '') + '/' + name, cleanup: () => fs.unlink(file) };
}
module.exports = { saveMemberImage };
