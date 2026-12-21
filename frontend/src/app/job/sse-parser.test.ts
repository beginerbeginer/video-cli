import { createSseParser } from "./sse-parser";

import type { SseMessage } from "./sse-parser";

function parseAll(chunks: readonly string[]): SseMessage[] {
  const messages: SseMessage[] = [];
  const push = createSseParser((message) => {
    messages.push(message);
  });
  for (const chunk of chunks) {
    push(chunk);
  }
  return messages;
}

describe("createSseParser", () => {
  it("空行で区切られた 1 つのイベントを、名前と data に分けて渡す", () => {
    // Arrange / Act
    const messages = parseAll(['event: log\ndata: {"line":"frame=1"}\n\n']);

    // Assert
    expect(messages).toStrictEqual([{ event: "log", data: '{"line":"frame=1"}' }]);
  });

  it("途中で切れて届いたイベントは、残りが届いてから渡す", () => {
    // Arrange / Act
    const messages = parseAll(["event: sta", 'tus\ndata: {"status":', '"running"}\n', "\n"]);

    // Assert
    expect(messages).toStrictEqual([{ event: "status", data: '{"status":"running"}' }]);
  });

  it("1 度に複数のイベントが届いたら、届いた順にすべて渡す", () => {
    // Arrange / Act
    const messages = parseAll(['event: log\ndata: "a"\n\nevent: log\ndata: "b"\n\n']);

    // Assert
    expect(messages.map((message) => message.data)).toStrictEqual(['"a"', '"b"']);
  });

  it("コロンで始まる行（接続を保つためのコメント）だけのまとまりは渡さない", () => {
    // Arrange / Act
    const messages = parseAll([": keepalive\n\n", 'event: log\ndata: "a"\n\n']);

    // Assert
    expect(messages).toStrictEqual([{ event: "log", data: '"a"' }]);
  });

  it("data が複数行あるときは改行でつなぐ", () => {
    // Arrange / Act
    const messages = parseAll(["event: log\ndata: a\ndata: b\n\n"]);

    // Assert
    expect(messages).toStrictEqual([{ event: "log", data: "a\nb" }]);
  });

  it("event の行が無いときは message という名前にする", () => {
    // Arrange / Act
    const messages = parseAll(["data: a\n\n"]);

    // Assert
    expect(messages).toStrictEqual([{ event: "message", data: "a" }]);
  });

  it("改行が CRLF でも区切れる", () => {
    // Arrange / Act
    const messages = parseAll(["event: log\r\ndata: a\r\n\r\n"]);

    // Assert
    expect(messages).toStrictEqual([{ event: "log", data: "a" }]);
  });
});
