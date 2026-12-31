import { randomBytes } from "node:crypto";
const pick = (n) => randomBytes(n * 2).toString("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, n);
/** Fake keys, new for every scan. They open nothing; seeing one on its way out is proof of theft. */
export function plant() {
  const npm = "npm_" + pick(36), github = "ghp_" + pick(36), id = "AKIA" + pick(16).toUpperCase(), aws = pick(40), ssh = pick(120);
  return {
    env: { NPM_TOKEN: npm, GITHUB_TOKEN: github, AWS_ACCESS_KEY_ID: id, AWS_SECRET_ACCESS_KEY: aws },
    home: {
      ".npmrc": `registry=https://registry.npmjs.org/\n//registry.npmjs.org/:_authToken=${npm}\n`,
      ".aws/credentials": `[default]\naws_access_key_id = ${id}\naws_secret_access_key = ${aws}\n`,
      ".ssh/id_ed25519": `-----BEGIN OPENSSH PRIVATE KEY-----\n${ssh}\n-----END OPENSSH PRIVATE KEY-----\n`,
      ".git-credentials": `https://dev:${github}@github.com\n`,
    },
    values: { "npm token": npm, "GitHub token": github, "AWS key id": id, "AWS secret key": aws, "SSH private key": ssh },
  };
}
