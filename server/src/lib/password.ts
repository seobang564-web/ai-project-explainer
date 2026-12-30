// 密码的规则，注册接口和重设密码的脚本共用。密码只存 bcrypt 哈希，不存明文。
export const PASSWORD_MIN = 8;
// bcrypt 最多只看密码的前 72 个字节，再长的部分不起作用，所以直接不让超过
const PASSWORD_MAX_BYTES = 72;

export const BCRYPT_ROUNDS = 10;

// 密码不合规时返回可以给使用者看的原因，合规返回 null
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `密码至少 ${PASSWORD_MIN} 位`;
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) return "密码太长了";
  return null;
}
