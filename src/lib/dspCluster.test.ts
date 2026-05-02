import { describe, expect, it } from "vitest";
import { generateClusterCatalog, parseClusterAddress } from "./dspCluster";

describe("dspCluster", () => {
  it("matches known gas giant ordinals for the imported cluster seed", () => {
    const catalog = generateClusterCatalog(parseClusterAddress("07198444-64-Z99-10"));

    const gasGiantsBySystem = new Map(
      catalog.map((system) => [
        system.name,
        system.planets.filter((planet) => planet.planetType === "gas_giant").map((planet) => planet.name),
      ]),
    );

    expect(gasGiantsBySystem.get("RanaSecunda")).toContain("RanaSecunda IV");
    expect(gasGiantsBySystem.get("RanaSecunda")).not.toContain("RanaSecunda III");
    expect(gasGiantsBySystem.get("Gamma Apodis")).toContain("Gamma Apodis III");
    expect(gasGiantsBySystem.get("Gamma Apodis")).not.toContain("Gamma Apodis IV");
  });
});
