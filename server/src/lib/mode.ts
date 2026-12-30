// 这份代码有两种运行方式，由 server/.env 里的 REQUIRE_LOGIN 决定：
//
//   本机模式（默认，不用设置任何东西）
//     下载到自己电脑上用。不用登录，所有数据都算在一个固定的"本机用户"名下，只有这台电脑能访问。
//
//   登录模式（REQUIRE_LOGIN=1）
//     放到服务器上给很多人用。每个人注册登录，只能看到自己的项目，用自己填的 API key；
//     服务器的 .env 里即使写了 ANTHROPIC_API_KEY 也不会被任何人用到。
//     这个模式必须同时设置 APP_SECRET（一长串随机字符），用来签发登录凭证、加密每个人的 API key。
import { hkdfSync } from "node:crypto";

export const LOGIN_REQUIRED = process.env.REQUIRE_LOGIN === "1";

// 本机模式下所有数据所属的用户（数据库迁移时已经建好）。它没有密码，登录模式下也不能用它登录
export const LOCAL_USER_ID = "local";
export const LOCAL_USER_EMAIL = "local@localhost";

const APP_SECRET = process.env.APP_SECRET?.trim() ?? "";

if (LOGIN_REQUIRED && APP_SECRET.length < 32) {
  console.error(
    [
      "",
      "  开了登录模式（REQUIRE_LOGIN=1），但是没有设置 APP_SECRET，或者它太短了（至少 32 个字符）。",
      "  用下面这条命令生成一个，写进 server/.env 的 APP_SECRET：",
      '    node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"',
      "  注意：APP_SECRET 换掉之后，所有人要重新登录，之前保存的 API key 也都解不开了（要重新填）。",
      "",
    ].join("\n"),
  );
  process.exit(1);
}

export const HAS_APP_SECRET = APP_SECRET.length >= 32;

// 从 APP_SECRET 派生出各自用途的密钥：登录凭证和加密设置不共用同一把
export function derivedKey(purpose: "session" | "settings"): Buffer {
  if (!HAS_APP_SECRET) throw new Error("APP_SECRET 没有设置");
  return Buffer.from(hkdfSync("sha256", APP_SECRET, "ai-project-explainer", purpose, 32));
}
