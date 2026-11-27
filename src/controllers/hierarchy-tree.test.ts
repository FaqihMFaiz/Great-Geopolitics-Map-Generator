// @vitest-environment jsdom

import { stratify } from "d3";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

let cleanupOrigins: typeof import("./hierarchy-tree").cleanupOrigins;

describe("hierarchy tree ancestry shadow nodes", () => {
  beforeAll(async () => {
    document.body.innerHTML = `<div id="dialogs"></div>`;
    const mod = await import("./hierarchy-tree");
    cleanupOrigins = mod.cleanupOrigins;
  });
  beforeEach(() => {
    document.body.innerHTML = `<div id="dialogs"></div>`;
  });

  test("does not create shadow nodes when cultures have no ancestry", () => {
    const cultures = [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "Shwazen", origins: [0] },
      { i: 2, name: "Angshire", origins: [0] }
    ];

    const result = cleanupOrigins(cultures as any);
    expect(result.some(c => c.shadow)).toBe(false);
    expect(result.map(c => c.i)).toEqual([0, 1, 2]);
    expect(result[1].origins).toEqual([0]);
    expect(result[2].origins).toEqual([0]);
  });

  test("groups cultures of the same ancestry under a common shadow origin", () => {
    const cultures = [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "Quenian", ancestry: "Elfish", origins: [0] },
      { i: 2, name: "Eldar", ancestry: "Elfish", origins: [0] },
      { i: 3, name: "Dunirr", ancestry: "Dwarven", origins: [0] },
      { i: 4, name: "Shwazen", origins: [0] }
    ];

    const result = cleanupOrigins(cultures as any);
    const shadowNodes = result.filter(c => c.shadow);
    expect(shadowNodes).toHaveLength(2);

    const elfishShadow = shadowNodes.find(s => s.name === "Elfish");
    const dwarvenShadow = shadowNodes.find(s => s.name === "Dwarven");

    expect(elfishShadow).toBeDefined();
    expect(dwarvenShadow).toBeDefined();
    expect(elfishShadow!.origins).toEqual([0]);
    expect(dwarvenShadow!.origins).toEqual([0]);
    expect(elfishShadow!.i).toBeLessThan(0);
    expect(dwarvenShadow!.i).toBeLessThan(0);
    expect(elfishShadow!.code).toBe("El");
    expect(dwarvenShadow!.code).toBe("Dw");

    const quenian = result.find(c => c.i === 1)!;
    const eldar = result.find(c => c.i === 2)!;
    const dunirr = result.find(c => c.i === 3)!;
    const shwazen = result.find(c => c.i === 4)!;

    // Cultures with ancestry should point to their ancestry shadow node
    expect(quenian.origins[0]).toBe(elfishShadow!.i);
    expect(eldar.origins[0]).toBe(elfishShadow!.i);
    expect(dunirr.origins[0]).toBe(dwarvenShadow!.i);

    // Culture without ancestry points to 0
    expect(shwazen.origins[0]).toBe(0);

    // Original cultures array is not mutated
    expect(cultures[1].origins).toEqual([0]);
    expect(cultures[2].origins).toEqual([0]);
  });

  test("preserves parent culture when a culture already has an origin within the ancestry", () => {
    const cultures = [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "Quenian", ancestry: "Elfish", origins: [0] },
      { i: 2, name: "Eldar", ancestry: "Elfish", origins: [1] }
    ];

    const result = cleanupOrigins(cultures as any);
    const elfishShadow = result.find(c => c.shadow && c.name === "Elfish")!;
    expect(elfishShadow).toBeDefined();

    const quenian = result.find(c => c.i === 1)!;
    const eldar = result.find(c => c.i === 2)!;

    expect(quenian.origins[0]).toBe(elfishShadow.i);
    expect(eldar.origins[0]).toBe(1);
  });

  test("can be stratified into a valid d3 hierarchy tree", () => {
    const cultures = [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "Quenian", ancestry: "Elfish", origins: [0] },
      { i: 2, name: "Eldar", ancestry: "Elfish", origins: [0] },
      { i: 3, name: "Dunirr", ancestry: "Dwarven", origins: [0] },
      { i: 4, name: "Shwazen", origins: [0] }
    ];

    const elements = cleanupOrigins(cultures as any);
    const root = stratify<any>()
      .id(d => String(d.i))
      .parentId(d => (d.origins[0] == null ? null : String(d.origins[0])))(elements);

    expect(root).toBeDefined();
    expect(root.id).toBe("0");

    // Children of root: shadow nodes + Shwazen (4)
    const childNames = root.children?.map(c => c.data.name);
    expect(childNames).toContain("Elfish");
    expect(childNames).toContain("Dwarven");
    expect(childNames).toContain("Shwazen");

    const elfishNode = root.children!.find(c => c.data.name === "Elfish");
    expect(elfishNode?.children?.map(c => c.data.name)).toEqual(["Quenian", "Eldar"]);

    const dwarvenNode = root.children!.find(c => c.data.name === "Dwarven");
    expect(dwarvenNode?.children?.map(c => c.data.name)).toEqual(["Dunirr"]);
  });

  test("ignores removed cultures when constructing shadow nodes", () => {
    const cultures = [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "Quenian", ancestry: "Elfish", origins: [0], removed: true },
      { i: 2, name: "Eldar", ancestry: "Elfish", origins: [0] }
    ];

    const result = cleanupOrigins(cultures as any);
    expect(result.some(c => c.i === 1)).toBe(false);
    const shadowNodes = result.filter(c => c.shadow);
    expect(shadowNodes).toHaveLength(1);
    expect(result.find(c => c.i === 2)!.origins[0]).toBe(shadowNodes[0].i);
  });

  test("assigns unique codes to shadow nodes avoiding existing culture codes", () => {
    const cultures = [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "Elendil", code: "El", ancestry: "Elfish", origins: [0] },
      { i: 2, name: "Eldar", code: "Ed", ancestry: "Elfish", origins: [0] }
    ];

    const result = cleanupOrigins(cultures as any);
    const elfishShadow = result.find(c => c.shadow && c.name === "Elfish")!;
    expect(elfishShadow.code).not.toBe("El");
    expect(elfishShadow.code).toBeTruthy();
  });
});

describe("hierarchy tree interactive actions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("triggers onBranch, onMergeToParent, and onOriginsChanged from selected node actions", async () => {
    document.body.innerHTML = `<div id="dialogs"></div><svg width="800" height="600"></svg>`;
    const { HierarchyTree } = await import("./hierarchy-tree");
    const cultures: any[] = [
      { i: 0, name: "Wildlands", origins: [null], cells: 10 },
      { i: 1, name: "RootA", code: "RA", origins: [0], cells: 20, color: "#cc3333" },
      { i: 2, name: "SubA", code: "SA", origins: [1], cells: 10, color: "#dd6666" },
      { i: 3, name: "RootB", code: "RB", origins: [0], cells: 15, color: "#3333cc" }
    ];
    vi.stubGlobal("pack", { cultures });

    let originsChangedFor = 0;
    let branchedFrom = 0;
    let mergedArgs: [number, number] | null = null;

    HierarchyTree.open({
      type: "cultures",
      data: cultures,
      onNodeEnter: () => {},
      onNodeLeave: () => {},
      onOriginsChanged: id => {
        originsChangedFor = id;
      },
      onBranch: id => {
        branchedFrom = id;
        const nextId = cultures.length;
        cultures.push({ i: nextId, name: "SubA2", code: "S2", origins: [id], cells: 5, color: "#ee9999" });
        return nextId;
      },
      onMergeToParent: (id, parentId) => {
        mergedArgs = [id, parentId];
        cultures[id].removed = true;
        return true;
      },
      getDescription: d => d.name,
      getShape: () => "circle"
    });

    const nodeSub = document.querySelector<SVGGElement>('#hierarchyTree_nodes g[data-id="2"]')!;
    expect(nodeSub).not.toBeNull();
    nodeSub.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    const branchBtn = document.getElementById("hierarchyTree_branchButton") as HTMLButtonElement;
    const mergeBtn = document.getElementById("hierarchyTree_mergeButton") as HTMLButtonElement;
    expect(branchBtn.style.display).not.toBe("none");
    expect(mergeBtn.style.display).not.toBe("none");

    // Branch a child from node 2
    branchBtn.click();
    expect(branchedFrom).toBe(2);
    expect(document.querySelector('#hierarchyTree_nodes g[data-id="4"]')).not.toBeNull();

    // Remove origin pill on selected node 4 to trigger onOriginsChanged
    const originPill = document.querySelector<HTMLButtonElement>("#hierarchyTree_selectedOrigins button")!;
    originPill.click();
    expect(originsChangedFor).toBe(4);

    // Click node 2 again and merge it into parent 1
    document
      .querySelector<SVGGElement>('#hierarchyTree_nodes g[data-id="2"]')!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    (document.getElementById("hierarchyTree_mergeButton") as HTMLButtonElement).click();
    expect(mergedArgs).toEqual([2, 1]);
    expect(document.querySelector('#hierarchyTree_nodes g[data-id="2"]')).toBeNull();
  });

  test("wraps the tree SVG in a vertical scroll viewport and grows SVG height on deep branching", async () => {
    document.body.innerHTML = `<div id="dialogs"></div><svg width="800" height="600"></svg>`;
    const { HierarchyTree } = await import("./hierarchy-tree");
    const cultures: any[] = [
      { i: 0, name: "Wildlands", origins: [null], cells: 10 },
      { i: 1, name: "Root", code: "RT", origins: [0], cells: 20, color: "#cc3333" },
      { i: 2, name: "Tier1", code: "T1", origins: [1], cells: 15, color: "#dd6666" }
    ];
    vi.stubGlobal("pack", { cultures });

    HierarchyTree.open({
      type: "cultures",
      data: cultures,
      onNodeEnter: () => {},
      onNodeLeave: () => {},
      onBranch: (id: number) => {
        const nextId = cultures.length;
        cultures.push({
          i: nextId,
          name: `Node${nextId}`,
          code: `N${nextId}`,
          origins: [id],
          cells: 5,
          color: "#ee9999"
        });
        return nextId;
      },
      getDescription: (d: { name: string }) => d.name,
      getShape: () => "circle"
    });

    const scroll = document.getElementById("hierarchyTree_scroll");
    const svgEl = scroll?.querySelector("svg");
    const details = document.getElementById("hierarchyTree_details");
    const styleText = document.getElementById("hierarchyTreeStyle")?.textContent ?? "";

    expect(scroll).not.toBeNull();
    expect(svgEl).not.toBeNull();
    expect(details?.parentElement?.id).toBe("hierarchyTree");
    expect(scroll?.contains(details!)).toBe(false);
    expect(styleText).toContain("overflow-y: scroll");

    const initialHeight = Number(svgEl!.getAttribute("height"));
    expect(initialHeight).toBeGreaterThanOrEqual(200);

    // Branch several levels deeper to verify SVG height scales beyond the initial 200px minimum
    for (let parentId = 2; parentId <= 5; parentId++) {
      document
        .querySelector<SVGGElement>(`#hierarchyTree_nodes g[data-id="${parentId}"]`)!
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
      (document.getElementById("hierarchyTree_branchButton") as HTMLButtonElement).click();
    }

    const grownHeight = Number(svgEl!.getAttribute("height"));
    expect(grownHeight).toBeGreaterThan(initialHeight);
  });
});
