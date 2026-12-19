// 加密保存每个人的 API key。
//
// 登录模式下，Setting 表里的值用 AES-256-GCM 加密后再存，密钥从 server/.env 的 APP_SECRET 派生。
// 这样数据库文件（或它的备份）单独泄露时，里面的 key 是看不出来的。
// 它防不了的情况：能登录这台服务器、同时看到 .env 和数据库的人，仍然可以解开。
//
// 本机模式下不加密（和以前一样）：数据库和 .env 本来就在使用者自己的电脑上，加密没有意义。
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { derivedKey, HAS_APP_SECRET, LOGIN_REQUIRED } from "./mode";

const PREFIX = "enc:v1:";

// owner 是"谁的哪一项设置"，加密时一起算进去：把一行密文原样搬到别人名下是解不开的
export function seal(plain: string, owner: string): string {
  if (!LOGIN_REQUIRED) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derivedKey("settings"), iv);
  cipher.setAAD(Buffer.from(owner, "utf8"));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

// 解不开（密钥换过、内容被改过）时抛错，由调用方当作"没有保存过"处理
export function open(stored: string, owner: string): string {
  if (!stored.startsWith(PREFIX)) return stored; // 本机模式下保存的，没加密
  if (!HAS_APP_SECRET) throw new Error("这项设置是加密保存的，但是没有设置 APP_SECRET");
  const raw = Buffer.from(stored.slice(PREFIX.length), "base64");
  const decipher = createDecipheriv("aes-256-gcm", derivedKey("settings"), raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(owner, "utf8"));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
