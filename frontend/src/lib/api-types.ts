// API のレスポンスの型。OpenAPI から生成した型（src/api/schema.d.ts、`npm run gen:api`）に名前を付けて部品に渡す。
// 部品ごとに独自の props の型を作る案もあるが、そうすると API の型との詰め替えが部品の数だけ増える。
import type { components } from "@/api/schema";

type Schemas = components["schemas"];

// サイドバーは id・表示名・まとまりしか使わない。既定値や選択肢まで求めると、
// ストーリーの仮データにフォームの値まで書くことになるので、部品が使う項目に絞る。
export type OperationSummary = Pick<Schemas["OperationSummary"], "id" | "label" | "group">;
export type OperationGroup = Schemas["OperationGroup"];
export type HealthStatus = Schemas["HealthStatus"];
export type FsEntry = Schemas["FsEntry"];
export type FsList = Schemas["FsList"];
export type VideoStreamInfo = Schemas["VideoStreamInfo"];
export type AudioStreamInfo = Schemas["AudioStreamInfo"];

// /api/probe はまだファイルのサイズを返さない（#131 で #88 に足す予定にしたが、入っていない）。
// MediaInfoPanel から表示を消す案もあるが、部品の見た目はこの issue（#90）では変えないので、
// API に足されるまで size_bytes だけを手で補う。API に入ったら生成した型だけにする。
export type MediaInfo = Schemas["MediaInfo"] & { size_bytes: number };
