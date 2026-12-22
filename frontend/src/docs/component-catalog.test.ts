import { COMPONENT_STATUSES, componentCatalog } from "./component-catalog";

describe("componentCatalog", () => {
  it("#106・#107・#108 で作る予定の部品がすべて載っている", () => {
    // Arrange
    const expected = [
      // #106 画面の枠とファイル選択
      "AppShell",
      "OperationSidebar",
      "HealthBanner",
      "ThemeToggle",
      "PathField",
      "FileBrowserDialog",
      "MediaInfoPanel",
      // #107 フォーム部品
      "Input",
      "FormField",
      "TimeInput",
      "TrimRangeBar",
      "NumberField",
      "PresetGroup",
      "CrfField",
      "RotateDirectionPicker",
      "CommandPreview",
      "OutputExistsWarning",
      "OperationFormLayout",
      // #108 実行パネルと concat
      "JobPanel",
      "LogViewer",
      "ConcatFileList",
      "ConcatCompatibility",
      "JobHistory",
    ];

    // Act
    const names = componentCatalog.map((entry) => entry.name);

    // Assert
    expect(names).toStrictEqual(expect.arrayContaining(expected));
  });

  it("#98 で concat の画面に組み込んだ部品は画面で使用中になり、#98 で使っていると分かる", () => {
    // Arrange
    const names = [
      "ConcatFileList",
      "ConcatCompatibility",
      "FileBrowserDialog",
      "JobPanel",
      "OperationFormLayout",
      "CommandPreview",
      "OutputExistsWarning",
    ];

    // Act
    const entries = names.map((name) => componentCatalog.find((entry) => entry.name === name));

    // Assert
    expect(entries.map((entry) => entry?.status)).toStrictEqual(names.map(() => "画面で使用中"));
    expect(entries.map((entry) => entry?.usedIn.includes(98))).toStrictEqual(names.map(() => true));
  });

  it("#90 で画面に組み込んだ部品は画面で使用中になっている", () => {
    // Arrange
    const names = [
      "Button",
      "Card",
      "AppShell",
      "OperationSidebar",
      "HealthBanner",
      "ThemeToggle",
      "OperationPlaceholder",
    ];

    // Act
    const statuses = names.map(
      (name) => componentCatalog.find((entry) => entry.name === name)?.status,
    );

    // Assert
    expect(statuses).toStrictEqual(names.map(() => "画面で使用中"));
  });

  it("#94 で画面に組み込んだファイル選択の部品は画面で使用中になっている", () => {
    // Arrange
    const names = ["PathField", "FileBrowserDialog", "MediaInfoPanel"];

    // Act
    const statuses = names.map(
      (name) => componentCatalog.find((entry) => entry.name === name)?.status,
    );

    // Assert
    expect(statuses).toStrictEqual(names.map(() => "画面で使用中"));
  });

  it("#95 で画面に組み込んだ部品は画面で使用中になっている", () => {
    // Arrange
    const names = ["JobPanel", "LogViewer", "JobHistory", "JobPanelSheet"];

    // Act
    const statuses = names.map(
      (name) => componentCatalog.find((entry) => entry.name === name)?.status,
    );

    // Assert
    expect(statuses).toStrictEqual(names.map(() => "画面で使用中"));
  });

  it("#96 で画面に組み込んだフォームの部品は画面で使用中になっている", () => {
    // Arrange
    const names = [
      "Input",
      "FormField",
      "TimeInput",
      "TrimRangeBar",
      "NumberField",
      "PresetGroup",
      "CrfField",
      "CommandPreview",
      "OutputExistsWarning",
      "OperationFormLayout",
    ];

    // Act
    const statuses = names.map(
      (name) => componentCatalog.find((entry) => entry.name === name)?.status,
    );

    // Assert
    expect(statuses).toStrictEqual(names.map(() => "画面で使用中"));
  });

  it("#97 で画面に組み込んだ回転の向きの部品は画面で使用中になっている", () => {
    // Arrange / Act
    const entry = componentCatalog.find((item) => item.name === "RotateDirectionPicker");

    // Assert
    expect(entry?.status).toBe("画面で使用中");
    expect(entry?.usedIn).toContain(97);
  });

  it("#97 の info の画面で使うメディア情報パネルに、#97 が載っている", () => {
    // Arrange / Act
    const entry = componentCatalog.find((item) => item.name === "MediaInfoPanel");

    // Assert
    expect(entry?.usedIn).toContain(97);
  });

  it("部品名が重複していない", () => {
    const names = componentCatalog.map((entry) => entry.name);

    expect(new Set(names).size).toBe(names.length);
  });

  it("どの部品にも担当 issue と、決められた状態のどれかが付いている", () => {
    for (const entry of componentCatalog) {
      expect(entry.issue).toBeGreaterThan(0);
      expect(COMPONENT_STATUSES).toContain(entry.status);
    }
  });

  it("画面で使う予定の issue が付いている", () => {
    for (const entry of componentCatalog) {
      expect(entry.usedIn.length).toBeGreaterThan(0);
    }
  });
});
