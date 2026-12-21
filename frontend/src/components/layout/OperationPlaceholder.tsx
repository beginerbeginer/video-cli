import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { OperationSummary } from "@/lib/api-types";

export interface OperationPlaceholderProps {
  operation?: Pick<OperationSummary, "id" | "label"> | undefined;
}

// 各操作のフォームは #96 以降で作る。それまで、選んだ操作がどれかだけをメイン領域に示す。
export function OperationPlaceholder({ operation }: OperationPlaceholderProps) {
  if (operation === undefined) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="text-lg font-semibold">操作を選んでください</h1>
          </CardTitle>
          <CardDescription>
            一覧から行いたい操作を選ぶと、ここに設定の画面が出ます。
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-lg font-semibold">{operation.label}</h1>
        </CardTitle>
        <CardDescription className="font-mono text-xs">{operation.id}</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          準備中
        </p>
      </CardContent>
    </Card>
  );
}
