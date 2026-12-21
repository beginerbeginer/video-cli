import { jobIdFromSearch } from "./job-from-url";

describe("jobIdFromSearch", () => {
  it("?job= の値をジョブの id として返す", () => {
    // Arrange / Act / Assert
    expect(jobIdFromSearch("?job=abc123")).toBe("abc123");
  });

  it.each([
    ["クエリが無い", ""],
    ["job が無い", "?theme=dark"],
    ["job が空", "?job="],
  ])("%s ときは undefined を返す", (_label, search) => {
    // Arrange / Act / Assert
    expect(jobIdFromSearch(search)).toBeUndefined();
  });
});
