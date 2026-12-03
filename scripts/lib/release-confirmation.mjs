import { setTimeout as delay } from "node:timers/promises";

const DEFAULT_TIMEOUT_MS = 120000;
const INPUT_SETTLE_MS = 100;

export function discardPendingInput(input) {
  let chunk = input.read();

  while (chunk !== null) {
    chunk = input.read();
  }
}

export function createInputGuard(input) {
  let active = true;

  const discard = () => undefined;

  input.setEncoding("utf8");
  input.on("data", discard);
  input.resume();

  const remove = () => {
    if (!active) {
      return;
    }

    active = false;
    input.off("data", discard);
    input.pause();
  };

  return {
    async release() {
      await delay(INPUT_SETTLE_MS);
      remove();
      discardPendingInput(input);
    },
    stop() {
      remove();
      input.pause();

      if (typeof input.unref === "function") {
        input.unref();
      }

      if (typeof input.destroy === "function") {
        input.destroy();
      }
    },
  };
}

export function readFreshAnswer(options) {
  const {
    question,
    input = process.stdin,
    output = process.stdout,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;

  input.setEncoding("utf8");
  discardPendingInput(input);

  return new Promise((resolve) => {
    let answer = "";
    let accepting = false;
    let settled = false;
    let timer;

    const finish = (value, message) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timer);
      input.off("data", onData);
      input.pause();

      if (message !== undefined) {
        output.write(message);
      }

      resolve(value);
    };

    const onData = (chunk) => {
      if (!accepting || settled) {
        return;
      }

      answer += String(chunk);
      const newline = answer.indexOf("\n");

      if (newline !== -1) {
        finish(answer.slice(0, newline).replace(/\r$/, ""));
      }
    };

    timer = setTimeout(() => {
      finish(null, "\nNo answer was received. Nothing was published.\n");
    }, timeoutMs);

    input.on("data", onData);
    input.resume();
    output.write(question);
    accepting = true;
  });
}
