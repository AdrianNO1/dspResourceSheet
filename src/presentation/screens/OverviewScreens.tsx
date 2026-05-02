import { ResourceIcon } from "../../components/ResourceIcon";
import { useMemo } from "react";
import { SearchableSelect, type SearchableSelectOption } from "../../components/SearchableSelect";
import type {
  OverviewViewModel,
  ResourceOriginBreakdownRow,
} from "../../application/workspaceQueries";
import type {
  ProductionOverviewStats,
  ProductionWarning,
} from "../../lib/productionPlanner";
import type { Project, ResourceSummary, SolarSystem } from "../../lib/types";

type ProjectOverviewScreenProps = {
  projects: Project[];
  selectedProjectId: string | null;
  selectedProject: Project | null;
  productionOverview: ProductionOverviewStats;
  productionWarnings: ProductionWarning[];
  warningSearchQuery: string;
  setWarningSearchQuery: (query: string) => void;
  onSelectProject: (projectId: string) => void;
  onOpenWarningTransport: (resourceId: string, targetSystemId: string | null, throughputPerMinute: number | null) => void;
  onOpenProductionSite: (siteId: string) => void;
  onFocusProductionItem: (itemKey: string) => void;
  onOpenProductionTab: () => void;
  onOpenPlanetLog: (planetId: string) => void;
  onSetRawIlsOverride: (planetId: string, resourceId: string, ilsCount: number) => void;
  onEnableSameSystemWarp: (siteId: string, dependencyItemKey: string) => void;
  formatValue: (value: number, digits?: number) => string;
  formatFixedValue: (value: number, digits?: number) => string;
};

export function ProjectOverviewScreen({
  projects,
  selectedProjectId,
  selectedProject,
  productionOverview,
  productionWarnings,
  warningSearchQuery,
  setWarningSearchQuery,
  onSelectProject,
  onOpenWarningTransport,
  onOpenProductionSite,
  onFocusProductionItem,
  onOpenProductionTab,
  onOpenPlanetLog,
  onSetRawIlsOverride,
  onEnableSameSystemWarp,
  formatValue,
  formatFixedValue,
}: ProjectOverviewScreenProps) {
  const normalizedWarningSearchQuery = warningSearchQuery.trim().toLowerCase();
  const filteredProductionWarnings = useMemo(() => {
    if (!normalizedWarningSearchQuery) {
      return productionWarnings;
    }

    function getFieldRank(fields: string[], baseRank: number) {
      const exactMatch = fields.some((field) => field.toLowerCase() === normalizedWarningSearchQuery);
      if (exactMatch) {
        return baseRank;
      }

      const prefixMatch = fields.some((field) => field.toLowerCase().startsWith(normalizedWarningSearchQuery));
      if (prefixMatch) {
        return baseRank + 0.25;
      }

      const wordPrefixMatch = fields.some((field) =>
        field.toLowerCase().split(/\s+/).some((word) => word.startsWith(normalizedWarningSearchQuery)),
      );
      if (wordPrefixMatch) {
        return baseRank + 0.5;
      }

      const containsMatch = fields.some((field) => field.toLowerCase().includes(normalizedWarningSearchQuery));
      return containsMatch ? baseRank + 0.75 : null;
    }

    function getWarningSearchRank(warning: ProductionWarning) {
      const directRank = getFieldRank([
        warning.title,
        warning.detail,
        warning.kind,
        warning.itemKey ?? "",
        warning.resourceId ?? "",
        warning.planetId ?? "",
        warning.solarSystemId ?? "",
      ], 0);
      if (directRank !== null) {
        return directRank;
      }

      const relatedItemRank = getFieldRank(
        (warning.relatedSites ?? []).flatMap((site) => [
          site.displayName,
          site.itemKey,
          site.dependencyItemKey,
        ]),
        10,
      );
      if (relatedItemRank !== null) {
        return relatedItemRank;
      }

      return getFieldRank(
        (warning.relatedSites ?? []).flatMap((site) => [
          site.planetName,
          site.solarSystemName,
          site.sameSystemTransportMode ?? "",
        ]),
        20,
      );
    }

    return productionWarnings
      .map((warning, index) => ({
        warning,
        index,
        rank: getWarningSearchRank(warning),
      }))
      .filter((entry): entry is { warning: ProductionWarning; index: number; rank: number } => entry.rank !== null)
      .sort((left, right) => (
        left.rank - right.rank ||
        Number(right.warning.severity === "danger") - Number(left.warning.severity === "danger") ||
        (right.warning.requiredIls ?? 0) - (left.warning.requiredIls ?? 0) ||
        left.index - right.index
      ))
      .map((entry) => entry.warning);
  }, [normalizedWarningSearchQuery, productionWarnings]);
  const extractionWarnings = filteredProductionWarnings.filter((warning) => warning.kind === "missing-extraction-ils" || warning.kind === "overbooked-extraction-ils");
  const outboundWarnings = filteredProductionWarnings.filter((warning) => warning.kind === "overbooked-outbound-ils");
  const productionStateWarnings = filteredProductionWarnings.filter((warning) => warning.kind === "unfinished-production-sites" || warning.kind === "shortage");

  function getWarningGroupLabel(warning: ProductionWarning) {
    if (warning.kind === "missing-extraction-ils" || warning.kind === "overbooked-extraction-ils") {
      return "Raw export";
    }
    if (warning.kind === "overbooked-outbound-ils") {
      return "Factory export";
    }
    if (warning.kind === "unfinished-production-sites") {
      return "Production";
    }
    return "Input coverage";
  }

  function getWarningHint(warning: ProductionWarning) {
    if (warning.kind === "overbooked-extraction-ils" || warning.kind === "missing-extraction-ils") {
      const cruiseCount = warning.relatedSites?.filter((site) => site.isLocalSystem && site.sameSystemTransportMode === "cruise").length ?? 0;
      if (cruiseCount > 0) {
        return `${cruiseCount} same-system ${cruiseCount === 1 ? "route is" : "routes are"} still cruising. Enabling warp on those target sites can lower source ILS pressure.`;
      }
      return "Review the receiving production sites before adding more source towers.";
    }
    if (warning.kind === "overbooked-outbound-ils") {
      return "Open the production site to raise outbound ILS or reduce what this site exports.";
    }
    if (warning.kind === "unfinished-production-sites") {
      return "Open Production to review placed site status.";
    }
    return "Open the item to inspect which placed sites still need inputs.";
  }

  function renderWarningCard(warning: ProductionWarning) {
    const suggestedIlsCount =
      warning.requiredIls !== null && warning.requiredIls !== undefined
        ? Math.ceil(warning.requiredIls)
        : null;
    const primaryRelatedSite = warning.relatedSites?.[0] ?? null;
    const actionableRelatedSites =
      warning.kind === "unfinished-production-sites"
        ? warning.relatedSites ?? []
        : (warning.relatedSites ?? []).slice(0, 4);

    return (
      <article key={warning.id} className={`overview-warning-card ${warning.severity === "danger" ? "warning-card-danger" : "warning-card-warning"}`}>
        <div className="overview-warning-card-top">
          <div>
            <span className="context-chip">{getWarningGroupLabel(warning)}</span>
            <strong>{warning.title}</strong>
          </div>
          {warning.requiredIls !== undefined || warning.configuredIls !== undefined ? (
            <div className="overview-warning-ils">
              <strong>{warning.requiredIls === null || warning.requiredIls === undefined ? "?" : formatFixedValue(warning.requiredIls, 2)}</strong>
              <span>/ {warning.configuredIls === null || warning.configuredIls === undefined ? "unset" : formatValue(warning.configuredIls)} ILS</span>
            </div>
          ) : null}
        </div>

        <p className="overview-warning-detail">{warning.detail}</p>
        <p className="helper-text">{getWarningHint(warning)}</p>

        <div className="overview-warning-metrics">
          {warning.throughputPerMinute !== null && warning.throughputPerMinute !== undefined ? (
            <span>{formatValue(warning.throughputPerMinute)} / min allocated</span>
          ) : null}
          {warning.requiredIls !== null && warning.requiredIls !== undefined && warning.configuredIls !== null && warning.configuredIls !== undefined ? (
            <span>{formatFixedValue(Math.max(0, warning.requiredIls - warning.configuredIls), 2)} ILS over</span>
          ) : null}
          {warning.relatedSites && warning.relatedSites.length > 0 ? (
            <span>
              {warning.relatedSites.length} {warning.kind === "unfinished-production-sites" ? "inactive" : "target"} {warning.relatedSites.length === 1 ? "site" : "sites"}
            </span>
          ) : null}
        </div>

        {actionableRelatedSites.length > 0 ? (
          <div className="overview-warning-sites">
            {actionableRelatedSites.map((site) => (
              <div key={`${warning.id}:${site.siteId}`} className="overview-warning-site-row">
                <div>
                  <strong>{site.displayName}</strong>
                  <span>
                    {site.solarSystemName} | {site.planetName} | {formatValue(site.throughputPerMinute)} / min
                    {site.isLocalSystem ? ` | same-system ${site.sameSystemTransportMode ?? "route"}` : ""}
                  </span>
                </div>
                <div className="overview-warning-actions">
                  {site.isLocalSystem && site.sameSystemTransportMode === "cruise" ? (
                    <button type="button" className="ghost-button" onClick={() => onEnableSameSystemWarp(site.siteId, site.dependencyItemKey)}>
                      Use warp
                    </button>
                  ) : null}
                  <button type="button" className="ghost-button" onClick={() => onOpenProductionSite(site.siteId)}>
                    Open site
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <div className="overview-warning-actions">
          {warning.resourceId && (
            <button
              type="button"
              className="ghost-button"
              onClick={() => onOpenWarningTransport(warning.resourceId ?? "", primaryRelatedSite?.solarSystemId ?? warning.solarSystemId ?? null, warning.throughputPerMinute ?? null)}
            >
              Transport calc
            </button>
          )}
          {warning.productionSiteId && (
            <button type="button" className="ghost-button" onClick={() => onOpenProductionSite(warning.productionSiteId ?? "")}>
              Open site
            </button>
          )}
          {!warning.productionSiteId && warning.itemKey && (
            <button type="button" className="ghost-button" onClick={() => onFocusProductionItem(warning.itemKey ?? "")}>
              Open item
            </button>
          )}
          {warning.kind === "unfinished-production-sites" && (
            <button type="button" className="ghost-button" onClick={onOpenProductionTab}>
              Open production
            </button>
          )}
          {warning.planetId && (
            <button type="button" className="ghost-button" onClick={() => onOpenPlanetLog(warning.planetId ?? "")}>
              Open planet ILS
            </button>
          )}
          {warning.resourceId && warning.planetId && suggestedIlsCount !== null && (
            <button type="button" className="ghost-button" onClick={() => onSetRawIlsOverride(warning.planetId ?? "", warning.resourceId ?? "", suggestedIlsCount)}>
              Set override {formatValue(suggestedIlsCount)}
            </button>
          )}
        </div>
      </article>
    );
  }

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Overview</p>
          <h2>{selectedProject ? `${selectedProject.name} progress` : "Project progress"}</h2>
        </div>
        <span className="helper-text">Selected project is shared with the Production and Projects tabs.</span>
      </div>

      <div className="project-pills">
        {projects.map((project) => (
          <button
            key={project.id}
            type="button"
            className={`project-pill ${project.id === selectedProjectId ? "project-pill-active" : ""}`}
            onClick={() => onSelectProject(project.id)}
          >
            {project.name}
            <span>{project.is_active === 1 ? "Active" : "Archived"}</span>
          </button>
        ))}
      </div>

      {selectedProject ? (
        <>
          <div className="transport-metric-grid">
            <article className="entry-stat">
              <span>Crafted targets</span>
              <strong>{productionOverview.importedCraftedCount}</strong>
              <span>{formatValue(productionOverview.plannedCraftedThroughput)} / min total</span>
            </article>
            <article className="entry-stat">
              <span>Planned lines</span>
              <strong>{productionOverview.plannedLineCount}</strong>
              <span>Imported factory footprint</span>
            </article>
            <article className="entry-stat">
              <span>Placed sites</span>
              <strong>{productionOverview.placedSiteCount}</strong>
              <span>{productionOverview.activeSiteCount} marked active</span>
            </article>
            <article className="entry-stat">
              <span>Raw goals covered</span>
              <strong>{productionOverview.totalRawGoals === 0 ? "None" : `${productionOverview.coveredRawGoals} / ${productionOverview.totalRawGoals}`}</strong>
              <span>{formatFixedValue(productionOverview.rawCoveragePercent, 1)}% coverage</span>
            </article>
          </div>

          <div className="overview-warning-layout">
            <section className="overview-breakdown-panel overview-warning-panel">
              <div className="overview-breakdown-heading">
                <h4>Warnings</h4>
                <span>
                  {filteredProductionWarnings.length}{normalizedWarningSearchQuery ? ` / ${productionWarnings.length}` : ""} total | {extractionWarnings.length} raw | {outboundWarnings.length} outbound | {productionStateWarnings.length} planning
                </span>
              </div>
              {productionWarnings.length > 0 ? (
                <>
                  <label className="overview-warning-search">
                    <span>Search warnings</span>
                    <input
                      type="search"
                      value={warningSearchQuery}
                      onChange={(event) => setWarningSearchQuery(event.target.value)}
                      placeholder="Search planets, systems, resources, or items"
                    />
                    {warningSearchQuery ? (
                      <button type="button" className="ghost-button" onClick={() => setWarningSearchQuery("")}>
                        Clear
                      </button>
                    ) : null}
                  </label>

                  {filteredProductionWarnings.length > 0 ? (
                    <div className="overview-warning-list">
                      {filteredProductionWarnings.map(renderWarningCard)}
                    </div>
                  ) : (
                    <p className="empty-state">No warnings match that search.</p>
                  )}
                </>
              ) : (
                <p className="empty-state">No planner warnings for this project right now.</p>
              )}
            </section>
          </div>
        </>
      ) : (
        <p className="empty-state">Create or select a project to see project-level progress.</p>
      )}
    </section>
  );
}

type RawResourcesScreenProps = {
  solarSystems: SolarSystem[];
  selectedOverviewResourceId: string;
  setSelectedOverviewResourceId: (resourceId: string) => void;
  overviewView: OverviewViewModel;
  miningSpeedPercent: number;
  openOverviewTransportModal: () => void;
  formatValue: (value: number, digits?: number) => string;
  formatFixedValue: (value: number, digits?: number) => string;
  isTargetMet: (currentPerMinute: number, targetPerMinute: number) => boolean;
  getProgressPercent: (summary: ResourceSummary) => number;
  getSummaryTargetPerMinute: (summary: ResourceSummary) => number;
  getRawCardPlanningLabel: (summary: ResourceSummary, miningSpeedPercent: number) => string | null;
  getBreakdownSecondaryText: (summary: ResourceSummary, row: ResourceOriginBreakdownRow) => string;
};

export function RawResourcesScreen({
  solarSystems,
  selectedOverviewResourceId,
  setSelectedOverviewResourceId,
  overviewView,
  miningSpeedPercent,
  openOverviewTransportModal,
  formatValue,
  formatFixedValue,
  isTargetMet,
  getProgressPercent,
  getSummaryTargetPerMinute,
  getRawCardPlanningLabel,
  getBreakdownSecondaryText,
}: RawResourcesScreenProps) {
  const {
    overviewResourceSummaries,
    selectedOverviewSummary,
    selectedOverviewTransportSources,
    selectedOverviewBreakdown,
    combinedTargetPerMinute,
    combinedCappedSupplyPerMinute,
    combinedProgressPercent,
  } = overviewView;

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Live Totals</p>
          <h2>Combined resource progress</h2>
        </div>
        <span className="helper-text">Click any resource to inspect which systems and planets supply it.</span>
      </div>
      <article className="overview-total-card">
        <div className="overview-total-header">
          <div>
            <h3>Total throughput</h3>
            <p>All targeted resources combined, normalized to per-minute output.</p>
          </div>
          <div className={`metric-line metric-line-inline ${isTargetMet(combinedCappedSupplyPerMinute, combinedTargetPerMinute) ? "metric-line-done" : ""}`}>
            <strong>{formatValue(combinedCappedSupplyPerMinute)}</strong>
            <span>/ {formatValue(combinedTargetPerMinute)} / min</span>
          </div>
        </div>
        <div className="progress-rail progress-rail-large">
          <span style={{ width: `${combinedProgressPercent}%` }} />
        </div>
      </article>
      <div className="resource-grid">
        {overviewResourceSummaries.map((summary) => {
          const planningLabel = getRawCardPlanningLabel(summary, miningSpeedPercent);
          return (
            <button
              key={summary.resourceId}
              type="button"
              className={`resource-card resource-card-button ${selectedOverviewResourceId === summary.resourceId ? "resource-card-active" : ""}`}
              onClick={() => setSelectedOverviewResourceId(summary.resourceId)}
            >
              <div className="resource-card-top">
                <div className="resource-title">
                  <ResourceIcon
                    name={summary.name}
                    iconUrl={summary.iconUrl}
                    colorStart={summary.colorStart}
                    colorEnd={summary.colorEnd}
                  />
                  <div>
                    <h3>{summary.name}</h3>
                    <p>Per minute</p>
                  </div>
                </div>
              </div>

              <div className={`metric-line metric-line-inline ${isTargetMet(summary.supplyPerMinute, getSummaryTargetPerMinute(summary)) ? "metric-line-done" : ""}`}>
                <strong>{formatValue(summary.supplyPerMinute)}</strong>
                <span>/ {formatValue(getSummaryTargetPerMinute(summary))} / min</span>
              </div>
              <div className="progress-rail">
                <span style={{ width: `${getProgressPercent(summary)}%` }} />
              </div>
              <div className="resource-meta">
                <span>{summary.placementCount} setups</span>
                {planningLabel ? (
                  <span>{planningLabel}</span>
                ) : (
                  summary.type !== "liquid_pump" && <span>{formatValue(summary.supplyPerMinute)} / min</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {selectedOverviewSummary ? (
        <article className="overview-detail-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Resource origins</p>
              <h3>{selectedOverviewSummary.name}</h3>
            </div>
            <div className="overview-detail-actions">
              <button
                type="button"
                className="primary-button"
                onClick={openOverviewTransportModal}
                disabled={selectedOverviewTransportSources.length === 0 || solarSystems.length === 0}
              >
                Open transport calc
              </button>
              <button
                type="button"
                className="ghost-button"
                onClick={() => setSelectedOverviewResourceId("")}
              >
                Close
              </button>
            </div>
          </div>

          <div className="overview-detail-summary">
            <div className="entry-stat">
              <span>Project target</span>
              <strong>{formatValue(getSummaryTargetPerMinute(selectedOverviewSummary))}</strong>
              <span>/ min</span>
            </div>
            <div className="entry-stat">
              <span>Active setups</span>
              <strong>{selectedOverviewSummary.placementCount}</strong>
              <span>Logged locations</span>
            </div>
            <div className="entry-stat">
              <span>Tracked output</span>
              <strong>{formatValue(selectedOverviewSummary.supplyPerMinute)}</strong>
              <span>/ min</span>
            </div>
          </div>

          {selectedOverviewBreakdown && (selectedOverviewBreakdown.systems.length > 0 || selectedOverviewBreakdown.planets.length > 0) ? (
            <div className="overview-breakdown-grid">
              <section className="overview-breakdown-panel">
                <div className="overview-breakdown-heading">
                  <h4>By system</h4>
                  <span>{selectedOverviewBreakdown.systems.length} systems</span>
                </div>
                <div className="overview-breakdown-list">
                  {selectedOverviewBreakdown.systems.map((row) => (
                    <article key={row.id} className="overview-breakdown-row">
                      <div className="overview-breakdown-row-top">
                        <div>
                          <strong>{row.name}</strong>
                        </div>
                        <div className="overview-breakdown-values">
                          <strong>{formatFixedValue(row.percentOfTotal, 1)}%</strong>
                          <span>{formatValue(row.supplyPerMinute)} / min</span>
                        </div>
                      </div>
                      <div className="progress-rail overview-breakdown-bar">
                        <span style={{ width: `${row.percentOfTotal}%` }} />
                      </div>
                      <div className="resource-meta">
                        <span>{getBreakdownSecondaryText(selectedOverviewSummary, row)}</span>
                        <span>{row.placementCount} setups</span>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              <section className="overview-breakdown-panel">
                <div className="overview-breakdown-heading">
                  <h4>By planet</h4>
                  <span>{selectedOverviewBreakdown.planets.length} planets</span>
                </div>
                <div className="overview-breakdown-list">
                  {selectedOverviewBreakdown.planets.map((row) => (
                    <article key={row.id} className="overview-breakdown-row">
                      <div className="overview-breakdown-row-top">
                        <div>
                          <strong>{row.name}</strong>
                          <span>{row.context}</span>
                        </div>
                        <div className="overview-breakdown-values">
                          <strong>{formatFixedValue(row.percentOfTotal, 1)}%</strong>
                          <span>{formatValue(row.supplyPerMinute)} / min</span>
                        </div>
                      </div>
                      <div className="progress-rail overview-breakdown-bar">
                        <span style={{ width: `${row.percentOfTotal}%` }} />
                      </div>
                      <div className="resource-meta">
                        <span>{getBreakdownSecondaryText(selectedOverviewSummary, row)}</span>
                        <span>{row.placementCount} setups</span>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          ) : (
            <p className="empty-state">No supply sources are logged for this resource yet.</p>
          )}
        </article>
      ) : (
        <p className="empty-state">Select a resource card to open its planet and system breakdown.</p>
      )}
    </section>
  );
}

type OverviewTransportModalProps = {
  isOpen: boolean;
  selectedOverviewSummary: ResourceSummary | null;
  overviewView: OverviewViewModel;
  solarSystems: SolarSystem[];
  overviewTransportTargetSystemId: string;
  setOverviewTransportTargetSystemId: (systemId: string) => void;
  recentSolarSystemId: string | null;
  overviewTransportThroughputPerMinute: number;
  setOverviewTransportThroughputPerMinute: (throughput: number) => void;
  closeOverviewTransportModal: () => void;
  formatValue: (value: number, digits?: number) => string;
  formatFixedValue: (value: number, digits?: number) => string;
};

export function OverviewTransportModal({
  isOpen,
  selectedOverviewSummary,
  overviewView,
  solarSystems,
  overviewTransportTargetSystemId,
  setOverviewTransportTargetSystemId,
  recentSolarSystemId,
  overviewTransportThroughputPerMinute,
  setOverviewTransportThroughputPerMinute,
  closeOverviewTransportModal,
  formatValue,
  formatFixedValue,
}: OverviewTransportModalProps) {
  if (!isOpen || !selectedOverviewSummary) {
    return null;
  }

  const targetSystemOptions: SearchableSelectOption[] = solarSystems.map((solarSystem) => ({
    value: solarSystem.id,
    label: solarSystem.name,
  }));

  const {
    overviewTransportUsesDefault,
    overviewTransportSystemRows,
    overviewTransportPlan,
    overviewTransportRows,
    overviewTransportTotalSupplyPerMinute,
    overviewTransportCoveragePercent,
    overviewTransportIncompleteSystemCount,
  } = overviewView;

  return (
    <div className="modal-backdrop" onClick={closeOverviewTransportModal}>
      <section
        className="modal-card overview-transport-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="section-heading">
          <div>
            <p className="eyebrow">Resource transport</p>
            <h2>{selectedOverviewSummary.name}</h2>
          </div>
          <button type="button" className="ghost-button" onClick={closeOverviewTransportModal}>
            Close
          </button>
        </div>

        <p className="helper-text">
          Closest systems fill first. Sources at the same distance split the remaining demand proportionally to their tracked output.
        </p>

        <div className="overview-transport-controls">
          <label className="field">
            <span>Target system</span>
            <SearchableSelect
              options={targetSystemOptions}
              value={overviewTransportTargetSystemId}
              onChange={setOverviewTransportTargetSystemId}
              recentValue={recentSolarSystemId}
              placeholder="Select system"
              searchPlaceholder="Search systems"
              emptyText="No systems match your search."
            />
          </label>

          <label className="field">
            <span>Throughput needed / min</span>
            <div className="input-with-hint">
              <input
                type="number"
                min={0}
                step="any"
                value={overviewTransportThroughputPerMinute}
                onChange={(event) => setOverviewTransportThroughputPerMinute(Number(event.target.value))}
                className={overviewTransportUsesDefault ? "input-with-inline-tag" : ""}
              />
              {overviewTransportUsesDefault && <span className="input-inline-hint">(default)</span>}
            </div>
          </label>
        </div>

        <div className="overview-transport-stat-grid">
          <div className="entry-stat">
            <span>Requested</span>
            <strong>{formatValue(overviewTransportPlan.requestedThroughputPerMinute)}</strong>
            <span>/ min</span>
          </div>
          <div className="entry-stat">
            <span>Assigned</span>
            <strong>{formatValue(overviewTransportPlan.assignedThroughputPerMinute)}</strong>
            <span>{formatFixedValue(overviewTransportCoveragePercent, 1)}% coverage</span>
          </div>
          <div className="entry-stat">
            <span>Target ILS needed</span>
            <strong>{formatFixedValue(overviewTransportPlan.totalTargetStationsNeeded, 1)}</strong>
            <span>Raw requirement</span>
          </div>
          <div className="entry-stat">
            <span>Total tracked supply</span>
            <strong>{formatValue(overviewTransportTotalSupplyPerMinute)}</strong>
            <span>{overviewTransportIncompleteSystemCount} systems missing cluster coordinates</span>
          </div>
        </div>

        {(overviewTransportIncompleteSystemCount > 0 || overviewTransportPlan.remainingThroughputPerMinute > 0) && (
          <div className="overview-transport-alerts">
            {overviewTransportIncompleteSystemCount > 0 && (
              <div className="overview-transport-alert">
                <strong>Missing coordinates</strong>
                <span>Import cluster systems in Settings to include every source system in the calculation.</span>
              </div>
            )}
            {overviewTransportPlan.remainingThroughputPerMinute > 0 && (
              <div className="overview-transport-alert">
                <strong>Uncovered demand</strong>
                <span>{formatValue(overviewTransportPlan.remainingThroughputPerMinute)} / min is still uncovered after the current closest-first allocation.</span>
              </div>
            )}
          </div>
        )}

        <div className="overview-transport-grid">
          <section className="overview-breakdown-panel">
            <div className="overview-breakdown-heading">
              <h4>Source systems</h4>
              <span>{overviewTransportSystemRows.length} source systems</span>
            </div>

            {overviewTransportSystemRows.length > 0 ? (
              <div className="overview-transport-system-list">
                {overviewTransportSystemRows.map((row) => {
                  const isTargetSystem = row.systemId === overviewTransportTargetSystemId;

                  return (
                    <article key={row.systemId} className="overview-transport-system-row">
                      <div className="overview-transport-system-copy">
                        <strong>{row.systemName}</strong>
                        <span>{row.planetCount} planets | {formatValue(row.supplyPerMinute)} / min tracked</span>
                      </div>

                      {isTargetSystem ? (
                        <span className="context-chip">Local route (0 ly)</span>
                      ) : row.distanceLy === null ? (
                        <span className="context-chip">Cluster import needed</span>
                      ) : (
                        <span className="context-chip">{formatFixedValue(row.distanceLy, 1)} ly</span>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="empty-state">No supply planets are logged for this resource yet.</p>
            )}
          </section>

          <section className="overview-breakdown-panel">
            <div className="overview-breakdown-heading">
              <h4>Source planets</h4>
              <span>{overviewTransportRows.length} planets</span>
            </div>

            {overviewTransportRows.length > 0 ? (
              <div className="overview-breakdown-list">
                {overviewTransportRows.map((row) => (
                  <article
                    key={row.id}
                    className={`overview-breakdown-row ${row.isComplete ? "" : "overview-transport-row-incomplete"}`}
                  >
                    <div className="overview-breakdown-row-top">
                      <div>
                        <strong>{row.name}</strong>
                        <span>{row.context}</span>
                      </div>
                      <div className="overview-breakdown-values">
                        <strong>{formatFixedValue(row.utilizationPercent, 1)}%</strong>
                        <span>{formatValue(row.assignedPerMinute)} / {formatValue(row.supplyPerMinute)} / min</span>
                      </div>
                    </div>

                    <div className="progress-rail overview-breakdown-bar">
                      <span style={{ width: `${Math.min(100, row.utilizationPercent)}%` }} />
                    </div>

                    {row.isComplete ? (
                      <div className="resource-meta overview-transport-row-meta">
                        <span>
                          {row.distanceLy === 0
                            ? "Local route"
                            : `${formatFixedValue(row.distanceLy ?? 0, 1)} ly | ${formatFixedValue(row.roundTripSeconds ?? 0, 1)} s round trip`}
                        </span>
                        <span>Source ILS {row.sourceStationsNeeded === null ? "Incomplete" : formatFixedValue(row.sourceStationsNeeded, 1)}</span>
                      </div>
                    ) : (
                      <div className="resource-meta overview-transport-row-meta">
                        <span className="transport-warning">Import cluster systems to include {row.systemName} in this calculation.</span>
                        <span>{formatValue(row.supplyPerMinute)} / min tracked</span>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p className="empty-state">No source planets are available for this transport calculation.</p>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}
