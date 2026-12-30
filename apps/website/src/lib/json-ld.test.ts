import { describe, expect, it } from "vitest";

import { toJsonLd } from "./json-ld";

describe("toJsonLd", () => {
  it("escapes < so a title cannot close the script tag", () => {
    const output = toJsonLd({ name: "</script><script>alert(1)</script>" });

    expect(output).not.toContain("<");
    expect(JSON.parse(output)).toEqual({
      name: "</script><script>alert(1)</script>",
    });
  });
});
