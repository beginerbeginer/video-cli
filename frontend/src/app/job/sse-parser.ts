export interface SseMessage {
  event: string;
  data: string;
}

/**
Server-Sent Events の本文を少しずつ受け取り、イベントがそろうたびに onMessage を呼ぶ。
Why not EventSource: jsdom に無くテストで MSW を通せないうえ、切れると勝手につなぎ直す。
API は接続のたびに最初からイベントを流し直すので、つなぎ直しは呼び出し側で数えながら行いたい。
*/
export function createSseParser(onMessage: (message: SseMessage) => void): (chunk: string) => void {
  let buffer = "";
  return (chunk) => {
    buffer = (buffer + chunk).replaceAll("\r\n", "\n");
    let end = buffer.indexOf("\n\n");
    while (end !== -1) {
      const message = parseBlock(buffer.slice(0, end));
      buffer = buffer.slice(end + 2);
      if (message !== undefined) {
        onMessage(message);
      }
      end = buffer.indexOf("\n\n");
    }
  };
}

function parseBlock(block: string): SseMessage | undefined {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) {
      event = line.slice("event:".length).trim();
    } else if (line.startsWith("data:")) {
      data.push(line.slice("data:".length).replace(/^ /, ""));
    }
  }
  return data.length === 0 ? undefined : { event, data: data.join("\n") };
}
