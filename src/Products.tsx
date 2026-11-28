import { lazy, Suspense, type FormEvent, useCallback, useEffect, useState } from "react";
import { authenticatedFetch, type WorkspaceSummary } from "./auth";
import { ChangeHistoryDialog } from "./ChangeHistoryDialog";
import { canLeavePage, pushRoute, routeChanged, useNavigationGuard } from "./navigation";
import { ContextMenu } from "./ContextMenu";
import { messages } from "./locales/pt-BR";
import { ScheduleEditor } from "./ScheduleEditor";
import { ExecutiveGanttHome } from "./ExecutiveGanttHome";
import { ExecutiveGanttFull } from "./ExecutiveGanttFull";

const ImportPreview = lazy(() => import("./ImportPreview").then((module) => ({ default: module.ImportPreview })));
const ProductComparisonPage = lazy(() => import("./ProductComparison").then((module) => ({ default: module.ProductComparisonPage })));
const comparisonPath = /^\/produtos\/([0-9a-f-]{36})\/comparar$/i;

interface Product {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  active: boolean;
  status: "vigente" | "em_estudo" | "arquivado";
  version: number;
}

export function Products({ workspace, userId, onAccessLost }: {
  workspace: WorkspaceSummary;
  userId: string | null;
  onAccessLost: () => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [cloneSource, setCloneSource] = useState<Product | null>(null);
  const [cloneName, setCloneName] = useState("");
  const [cloneError, setCloneError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | Product["status"]>("all");
  const [scheduleProductId, setScheduleProductId] = useState<string | null>(() =>
    window.location.pathname.match(/^\/produtos\/([0-9a-f-]{36})\/cronograma$/i)?.[1] ?? null
  );
  const [comparisonProductId, setComparisonProductId] = useState(() =>
    window.location.pathname.match(comparisonPath)?.[1].toLowerCase() ?? null);
  const [showImport, setShowImport] = useState(() => window.location.pathname === "/produtos/importar");
  const [showExecutive, setShowExecutive] = useState(() =>
    window.location.pathname === "/produtos/cronograma-executivo");
  const [scheduleReturnToExecutive, setScheduleReturnToExecutive] = useState(() =>
    window.history.state?.returnToExecutive === true);
  const canEdit = workspace.role === "admin" || workspace.role === "editor";
  const endpoint = `/api/workspaces/${workspace.id}/products`;
  const selected = products.find((product) => product.id === selectedId) ?? null;
  const visibleProducts = products.filter((product) =>
    (statusFilter === "all" || product.status === statusFilter) &&
    product.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));
  const productDirty = creating ? Boolean(name || description)
    : Boolean(selected && (name !== selected.name || description !== (selected.description ?? "")));
  const defaultCloneName = (product: Product) => {
    const suffix = " (cópia)";
    return product.name.slice(0, 200 - suffix.length) + suffix;
  };
  const cloneDirty = Boolean(cloneSource && cloneName !== defaultCloneName(cloneSource));
  useNavigationGuard(!creating && productDirty, busy && !creating && !cloneSource);
  const statusLabel = (status: Product["status"]) => messages.productStatus[status];

  const load = useCallback(async (savedProduct?: Product) => {
    if (!savedProduct) setState("loading");
    try {
      const response = await authenticatedFetch(endpoint);
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (!response.ok) throw new Error("Product lookup failed.");
      const data = await response.json() as { products: Product[] };
      if (!Array.isArray(data.products)) throw new Error("Product response is invalid.");
      setProducts(data.products.map((product) => ({ ...product,
        status: product.status ?? (product.active ? "vigente" : "arquivado") })));
      setState("ready");
    } catch {
      if (savedProduct) setProducts((current) => current.some(({ id }) => id === savedProduct.id)
        ? current.map((product) => product.id === savedProduct.id ? savedProduct : product)
        : [...current, savedProduct]);
      else setState("error");
    }
  }, [endpoint, onAccessLost]);

  useEffect(() => { if (!showExecutive) queueMicrotask(() => void load()); },
    [load, showExecutive, comparisonProductId]);

  useEffect(() => {
    const syncRoute = () => {
      const path = window.location.pathname;
      setCreating(false);
      setSelectedId(null);
      setCloneSource(null);
      setShowExecutive(path === "/produtos/cronograma-executivo");
      setShowImport(path === "/produtos/importar");
      setScheduleProductId(path.match(/^\/produtos\/([0-9a-f-]{36})\/cronograma$/i)?.[1] ?? null);
      setComparisonProductId(path.match(comparisonPath)?.[1].toLowerCase() ?? null);
      setScheduleReturnToExecutive(window.history.state?.returnToExecutive === true);
    };
    window.addEventListener("popstate", syncRoute);
    window.addEventListener(routeChanged, syncRoute);
    return () => {
      window.removeEventListener("popstate", syncRoute);
      window.removeEventListener(routeChanged, syncRoute);
    };
  }, []);

  function selectProduct(product: Product) {
    if (!canLeavePage()) return;
    setCreating(false);
    setSelectedId(product.id);
    setName(product.name);
    setDescription(product.description ?? "");
    setFeedback("");
  }

  function openSchedule(product: Product) {
    if (!canLeavePage()) return;
    pushRoute(`/produtos/${product.id}/cronograma`);
  }

  function newProduct() {
    if (!canLeavePage()) return;
    setSelectedId(null);
    setCreating(true);
    setName("");
    setDescription("");
    setFeedback("");
  }

  function cancelEdit() {
    setSelectedId(null);
    setName("");
    setDescription("");
    setFeedback("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || busy) return;
    setBusy(true);
    setFeedback("");
    try {
      const response = await authenticatedFetch(creating ? endpoint : `${endpoint}/${selectedId}`, {
        method: creating ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, ...(!creating && selected ? { version: selected.version } : {}) })
      });
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (!response.ok) {
        const data = await response.json() as { code?: string };
        setFeedback(data.code === "duplicate" ? messages.productDuplicate
          : data.code === "stale" ? messages.productStale : messages.productSaveError);
        return;
      }
      const data = await response.json() as { product: Product };
      await load(data.product);
      if (creating) ensureVisible(data.product);
      setCreating(false);
      setSelectedId(creating ? null : data.product.id);
      setName(data.product.name);
      setDescription(data.product.description ?? "");
      setFeedback(creating ? messages.productCreated : messages.productSaved);
    } catch { setFeedback(messages.productSaveError); }
    finally { setBusy(false); }
  }

  async function changeStatus(product: Product, status: Product["status"]) {
    if (!canEdit || busy || status === product.status) return;
    if (selectedId === product.id && !canLeavePage()) return;
    if (status === "vigente" && !window.confirm(messages.confirmProductVisible(product.name))) return;
    if (status === "arquivado" && !window.confirm(messages.confirmProductArchive(product.name))) return;
    const reason = window.prompt(messages.productStatusReason);
    if (!reason?.trim() || reason.trim().length < 10) return;
    setBusy(true);
    setFeedback("");
    try {
      const response = await authenticatedFetch(`${endpoint}/${product.id}/status`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, version: product.version, reason: reason.trim() })
      });
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (!response.ok) {
        const data = await response.json() as { code?: string };
        setFeedback(data.code === "stale" ? messages.productStale : messages.productStatusError);
        return;
      }
      await load();
      if (selectedId === product.id) setSelectedId(null);
      setFeedback(messages.productStatusSaved);
    } catch { setFeedback(messages.productStatusError); }
    finally { setBusy(false); }
  }

  function ensureVisible(product: Product) {
    if (!product.name.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR"))) setSearch("");
    if (statusFilter !== "all" && product.status !== statusFilter) setStatusFilter("all");
  }

  function startClone(product: Product) {
    if (!canLeavePage()) return;
    cancelEdit();
    setCloneSource(product);
    setCloneName(defaultCloneName(product));
    setCloneError("");
    setFeedback("");
  }

  async function cloneProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || !cloneSource || busy) return;
    const requestedName = cloneName.trim();
    if (!requestedName || requestedName.length > 200) {
      setCloneError(messages.cloneProductInvalidName);
      return;
    }
    setBusy(true);
    setCloneError("");
    try {
      const response = await authenticatedFetch(`${endpoint}/${cloneSource.id}/clone`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: requestedName })
      });
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (!response.ok) {
        const data = await response.json() as { code?: string };
        setCloneError(data.code === "duplicate" ? messages.productDuplicate
          : response.status === 404 ? messages.cloneProductSourceMissing : messages.cloneProductError);
        return;
      }
      const data = await response.json() as { product: Product };
      await load(data.product);
      ensureVisible(data.product);
      setCloneSource(null);
      setFeedback(messages.cloneProductSuccess);
    } catch { setCloneError(messages.cloneProductError); }
    finally { setBusy(false); }
  }

  if (comparisonProductId) return <Suspense fallback={<p role="status">{messages.comparison.loading}</p>}>
    <ProductComparisonPage key={comparisonProductId} initialProductId={comparisonProductId} products={products}
      catalogState={state} workspaceId={workspace.id} onRetryCatalog={() => void load()} onAccessLost={onAccessLost}
      onBack={() => { if (canLeavePage()) pushRoute("/produtos"); }} />
  </Suspense>;

  if (showImport && canEdit) return <Suspense fallback={<p role="status">{messages.importLoading}</p>}>
    <ImportPreview workspaceId={workspace.id} onAccessLost={onAccessLost}
      onImported={(productId) => {
        pushRoute(`/produtos/${productId}/cronograma`);
        void load();
      }}
      onBack={() => { if (canLeavePage()) pushRoute("/produtos"); }} />
  </Suspense>;

  if (scheduleProductId) {
    const scheduleProduct = products.find((item) => item.id === scheduleProductId);
    const backToProducts = () => {
      pushRoute(scheduleReturnToExecutive
        ? "/produtos/cronograma-executivo" : "/produtos");
    };
    if (state === "loading") return <p role="status">{messages.productsLoading}</p>;
    if (state === "error") return <div role="alert"><p>{messages.productsError}</p>
      <button type="button" onClick={() => void load()}>{messages.retry}</button></div>;
    return scheduleProduct
      ? <ScheduleEditor workspace={workspace} product={scheduleProduct} userId={userId}
          backLabel={scheduleReturnToExecutive ? messages.backToExecutive : undefined}
          onBack={backToProducts} onAccessLost={onAccessLost} />
      : <div role="alert"><p>{messages.scheduleNotFound}</p>
          <button type="button" onClick={backToProducts}>{messages.backToProducts}</button></div>;
  }

  if (showExecutive) return <ExecutiveGanttFull key={workspace.id} workspaceId={workspace.id}
    onAccessLost={onAccessLost}
    onBack={() => pushRoute("/produtos")}
    onOpenProduct={(productId) => {
      pushRoute(`/produtos/${productId}/cronograma`, { returnToExecutive: true });
    }} />;

  return (
    <section className="products" aria-labelledby="products-title">
      <h2 id="products-title" className="visually-hidden">{messages.products}</h2>
      <div className="products-toolbar">
        {canEdit && <>
          <button type="button" className="jl-button jl-button--primary" disabled={busy} onClick={newProduct}>{messages.registerProduct}</button>
          <button type="button" className="jl-button jl-button--secondary" disabled={busy}
            onClick={() => { if (canLeavePage()) pushRoute("/produtos/importar"); }}>{messages.importTitle}</button>
        </>}
        <input className="product-search" type="search" aria-label={messages.productSearch}
          placeholder={messages.productSearch} value={search}
          onChange={(event) => setSearch(event.target.value)} />
        <select className="product-status-filter" aria-label={messages.productStatusFilter} value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
          <option value="all">{messages.productStatusAll}</option>
          {(["vigente", "em_estudo", "arquivado"] as const).map((status) =>
            <option key={status} value={status}>{statusLabel(status)}</option>)}
        </select>
      </div>
      {state === "loading" && <p role="status">{messages.productsLoading}</p>}
      {state === "error" && <div role="alert"><p>{messages.productsError}</p><button type="button" onClick={() => void load()}>{messages.retry}</button></div>}
      {state === "ready" && products.length === 0 && <p>{messages.productsEmpty}</p>}
      {state === "ready" && products.length > 0 && visibleProducts.length === 0 &&
        <p>{messages.productFilterEmpty}</p>}
      {state === "ready" && visibleProducts.length > 0 && (
        <ul className="product-list">
          {visibleProducts.map((product) => (
            <li className="product-card" key={product.id}>
              <a className="product-card__body" href={`/produtos/${product.id}/cronograma`}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault(); openSchedule(product);
                }}>
                <div className="product-card__topline">
                  <span className="product-card__open" title={product.name}>
                  {product.name}
                  </span>
                  <span className={`product-card__status${product.active ? "" : " product-card__status--archived"}`}>
                    {statusLabel(product.status)}
                  </span>
                </div>
              </a>
              <div className="product-card__actions">
                <button type="button" className="product-card__icon" aria-disabled="true"
                  aria-describedby={`product-history-help-${product.id}`} title={messages.productHistoryUnavailable}
                  aria-label={`${messages.productHistory}: ${product.name}`}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16M4 10h16M4 14.5h10M4 19h10" /></svg>
                </button>
                <span className="visually-hidden" id={`product-history-help-${product.id}`}>{messages.productHistoryUnavailable}</span>
                <ContextMenu className="product-card__menu" label={`${messages.productActions}: ${product.name}`}
                  title={messages.productActions} menuId={`product-menu-${product.id}`}>
                    <a role="menuitem" href={`/produtos/${product.id}/comparar`} onClick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      if (!canLeavePage()) return;
                      pushRoute(event.currentTarget.href);
                    }}>{messages.comparison.open}</a>
                    {canEdit && product.active && <button role="menuitem" type="button" onClick={() => {
                      selectProduct(product);
                    }}>{messages.editProduct}</button>}
                    {canEdit && <button role="menuitem" type="button" onClick={() => startClone(product)}>{messages.cloneProduct}</button>}
                    {canEdit && (["vigente", "em_estudo", "arquivado"] as const).filter((status) => status !== product.status)
                      .map((status) => <button key={status} role="menuitem" type="button"
                        onClick={() => void changeStatus(product, status)}>{status === "arquivado" ? messages.archiveProduct : messages.productStatusSet(statusLabel(status))}</button>)}
                </ContextMenu>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ExecutiveGanttHome key={workspace.id} workspaceId={workspace.id} onAccessLost={onAccessLost}
        onOpenFull={() => {
          if (!canLeavePage()) return;
          pushRoute("/produtos/cronograma-executivo");
        }} />
      {creating && canEdit && (
        <ChangeHistoryDialog title={messages.newProduct} closeLabel={messages.closeForm} className="product-dialog"
          onClose={() => { setCreating(false); cancelEdit(); }} dismissOnBackdrop={false}
          hasUnsavedChanges={productDirty} busy={busy} footer={(requestClose) => <>
            <button type="button" className="back-button" disabled={busy} onClick={requestClose}>{messages.cancel}</button>
            <button type="submit" form="create-product" disabled={busy}>{messages.save}</button>
          </>}>
          <form id="create-product" className="product-form" onSubmit={(event) => void save(event)}>
            <label htmlFor="product-name">{messages.productName}</label>
            <input id="product-name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
            <label htmlFor="product-description">{messages.productDescription}</label>
            <textarea id="product-description" maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
            {feedback && <p role="alert" className="feedback">{feedback}</p>}
          </form>
        </ChangeHistoryDialog>
      )}
      {selected && !creating && (
        <section className="product-details" aria-labelledby="product-details-title">
          <h3 id="product-details-title">{messages.productDetails}</h3>
          {canEdit && selected.active ? (
            <form className="product-form" onSubmit={(event) => void save(event)}>
              <label htmlFor="product-name">{messages.productName}</label>
              <input id="product-name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
              <label htmlFor="product-description">{messages.productDescription}</label>
              <textarea id="product-description" maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
              <div className="product-form__actions">
                <button type="submit" disabled={busy}>{messages.save}</button>
                <button type="button" className="back-button" disabled={busy} onClick={() => { if (canLeavePage()) cancelEdit(); }}>{messages.cancel}</button>
              </div>
            </form>
          ) : (
            <dl><dt>{messages.productName}</dt><dd>{selected.name}</dd><dt>{messages.productDescription}</dt><dd>{selected.description || messages.noDescription}</dd></dl>
          )}
          {canEdit && <div className="product-detail-actions">
            {(["vigente", "em_estudo", "arquivado"] as const).filter((status) => status !== selected.status)
              .map((status) => <button key={status} type="button" disabled={busy}
                onClick={() => void changeStatus(selected, status)}>{status === "arquivado" ? messages.archiveProduct : messages.productStatusSet(statusLabel(status))}</button>)}
          </div>}
        </section>
      )}
      {cloneSource && canEdit && <ChangeHistoryDialog title={messages.cloneProductTitle} closeLabel={messages.closeForm}
        className="product-dialog"
        onClose={() => setCloneSource(null)} dismissOnBackdrop={false} hasUnsavedChanges={cloneDirty} busy={busy}
        footer={(requestClose) => <>
          <button type="button" className="back-button" disabled={busy} onClick={requestClose}>{messages.cancel}</button>
          <button type="submit" form="clone-product" disabled={busy || !cloneName.trim()}>
            {busy ? messages.cloningProduct : messages.cloneProductSubmit}
          </button>
        </>}>
        <form id="clone-product" className="product-form" onSubmit={(event) => void cloneProduct(event)}>
          <label htmlFor="clone-product-name">{messages.cloneProductName}</label>
          <input id="clone-product-name" required maxLength={200} value={cloneName}
            onChange={(event) => setCloneName(event.target.value)} aria-invalid={!!cloneError}
            aria-describedby={cloneError ? "clone-product-error" : undefined} />
          {cloneError && <p id="clone-product-error" role="alert">{cloneError}</p>}
        </form>
      </ChangeHistoryDialog>}
      {!creating && feedback && <p role="alert" className="feedback">{feedback}</p>}
    </section>
  );
}
