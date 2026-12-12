"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import "./admin.css";
import "./admin-outlet.css";

type Brand = { id: string; name: string };
type Category = { id: string; name: string };
type Variant = { id: string; size: string; stock: number; product_id: string };
type Product = { id: string; name: string; description: string | null; audience: string; category_id: string | null; brand_id: string | null; price_cash_ars: number | null; price_3_installments_ars: number | null; image_url: string | null; image_url_2: string | null; active: boolean; is_outlet: boolean | null; compare_at_price_ars: number | null; brands: Brand[]; product_variants: Variant[] };

const adminEmail = "mateogonzaleztortilla@gmail.com";
const adminUsername = "proarqueros2026";
const createSlug = (name: string) => `${name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${Date.now().toString(36)}`;
const clothingSizeOrder = ["XS", "S", "M", "L", "XL"];
const sizesFor = (category: string, audience: string) => category === "Guantes"
  ? (audience === "Junior" ? ["4", "5", "6", "7"] : ["8", "9", "10", "11"])
  : category === "Indumentaria"
    ? (audience === "Junior" ? ["8", "10", "12", "14", "16"] : ["XS", "S", "M", "L", "XL"])
    : ["Único"];
const sizeOrder = (a: Variant, b: Variant) => {
  const aNumber = /^\d+(?:\.\d+)?$/.test(a.size) ? Number(a.size) : Number.POSITIVE_INFINITY;
  const bNumber = /^\d+(?:\.\d+)?$/.test(b.size) ? Number(b.size) : Number.POSITIVE_INFINITY;
  if (aNumber !== bNumber) return aNumber - bNumber;
  const aClothing = clothingSizeOrder.indexOf(a.size);
  const bClothing = clothingSizeOrder.indexOf(b.size);
  if (aClothing !== bClothing) return (aClothing < 0 ? 99 : aClothing) - (bClothing < 0 ? 99 : bClothing);
  return a.size.localeCompare(b.size, "es", { numeric: true });
};
const totalStock = (product: Product) => product.product_variants.reduce((sum, variant) => sum + variant.stock, 0);

export default function AdminPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState("");
  const [onlyOutlet, setOnlyOutlet] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmMedia, setConfirmMedia] = useState<"image" | "image2" | null>(null);
  const [sizeToAdd, setSizeToAdd] = useState("");
  const [createCategory, setCreateCategory] = useState("");
  const [createAudience, setCreateAudience] = useState("Adulto");
  const editingCategory = editing ? categories.find((category) => category.id === editing.category_id)?.name ?? "" : "";
  const editingSizes = editing ? sizesFor(editingCategory, editing.audience) : [];

  async function load() {
    if (!supabase) return setMessage("Falta configurar Supabase.");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return setIsAdmin(false);
    const access = await supabase.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
    if (!access.data) return setMessage("Tu cuenta no tiene acceso de administración.");
    setIsAdmin(true);
    const [productResult, brandResult, categoryResult] = await Promise.all([
      supabase.from("products").select("id,name,description,audience,category_id,brand_id,price_cash_ars,price_3_installments_ars,image_url,image_url_2,active,is_outlet,compare_at_price_ars,brands(id,name),product_variants(id,size,stock,product_id)").order("name").limit(250),
      supabase.from("brands").select("id,name").order("name"),
      supabase.from("categories").select("id,name").order("name"),
    ]);
    setProducts((productResult.data ?? []) as Product[]);
    setBrands((brandResult.data ?? []) as Brand[]);
    setCategories((categoryResult.data ?? []) as Category[]);
  }

  useEffect(() => { load(); }, []);

  async function upload(productId: string, file: File, kind: "image" | "image2") {
    if (!supabase) return false;
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/avif"];
    if (!allowed.includes(file.type)) { setMessage("Usá JPG, PNG, WEBP o AVIF."); return false; }
    if (file.size > 50 * 1024 * 1024) { setMessage("El archivo no puede superar 50 MB."); return false; }
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
    const path = `${productId}/${kind}-${Date.now()}.${extension}`;
    const uploaded = await supabase.storage.from("product-media").upload(path, file, { contentType: file.type });
    if (uploaded.error) { setMessage(uploaded.error.message); return false; }
    const { data: url } = supabase.storage.from("product-media").getPublicUrl(path);
    const updated = await supabase.from("products").update(kind === "image" ? { image_url: url.publicUrl } : { image_url_2: url.publicUrl }).eq("id", productId);
    if (updated.error) { setMessage(updated.error.message); return false; }
    return true;
  }

  async function login(event: FormEvent) {
    event.preventDefault();
    if (!supabase || username !== adminUsername) return setMessage("Usuario o contraseña incorrectos.");
    const result = await supabase.auth.signInWithPassword({ email: adminEmail, password });
    setMessage(result.error ? "Usuario o contraseña incorrectos." : "Sesión iniciada.");
    if (!result.error) load();
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const name = String(form.get("name") ?? "").trim();
    const brandId = String(form.get("brand_id") ?? "");
    const categoryId = String(form.get("category_id") ?? "");
    const photo = form.get("photo");
    const photo2 = form.get("photo2");
    if (!name || !brandId || !categoryId) return setMessage("Completá nombre, marca y categoría.");
    setUploading(true);
    const inserted = await supabase.from("products").insert({ name, slug: createSlug(name), brand_id: brandId, category_id: categoryId, audience: String(form.get("audience") ?? "Adulto"), description: String(form.get("description") ?? "").trim() || null, price_cash_ars: Number(form.get("price")) || null, price_3_installments_ars: Number(form.get("price3")) || null, is_outlet: form.get("is_outlet") === "on", compare_at_price_ars: Number(form.get("compare_price")) || null, active: true }).select("id").single();
    if (inserted.error || !inserted.data) { setUploading(false); return setMessage(inserted.error?.message ?? "No se pudo crear el producto."); }
    const categoryName = categories.find((category) => category.id === categoryId)?.name ?? "";
    const variants = sizesFor(categoryName, String(form.get("audience") ?? "Adulto")).map((size) => ({ product_id: inserted.data.id, size, stock: Math.max(0, Number(form.get(`stock_${size}`)) || 0) }));
    const variantResult = await supabase.from("product_variants").insert(variants);
    if (variantResult.error) { setUploading(false); return setMessage(`Producto creado, pero no se pudo guardar el stock: ${variantResult.error.message}`); }
    if (photo instanceof File && photo.size > 0) await upload(inserted.data.id, photo, "image");
    if (photo2 instanceof File && photo2.size > 0) await upload(inserted.data.id, photo2, "image2");
    setUploading(false);
    setMessage(photo instanceof File && photo.size > 0 ? "Producto y foto cargados correctamente." : "Producto creado. Podés agregarle una foto cuando quieras.");
    formElement.reset();
    setCreateCategory("");
    load();
  }

  async function updateProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !editing) return;
    const form = new FormData(event.currentTarget);
    const result = await supabase.from("products").update({ name: String(form.get("name") ?? "").trim(), brand_id: String(form.get("brand_id")) || null, category_id: String(form.get("category_id")) || null, audience: String(form.get("audience")), description: String(form.get("description") ?? "").trim() || null, price_cash_ars: Number(form.get("price")) || null, price_3_installments_ars: Number(form.get("price3")) || null, is_outlet: form.get("is_outlet") === "on", compare_at_price_ars: Number(form.get("compare_price")) || null, active: form.get("active") === "on" }).eq("id", editing.id);
    if (result.error) return setMessage(result.error.message);
    for (const variant of editing.product_variants) {
      if (form.get(`edit_variant_${variant.id}`) === null) continue;
      const stock = Math.max(0, Number(form.get(`edit_variant_${variant.id}`)) || 0);
      const stockResult = await supabase.from("product_variants").update({ stock }).eq("id", variant.id);
      if (stockResult.error) return setMessage(`No se pudo guardar el stock de ${variant.size}: ${stockResult.error.message}`);
    }
    setMessage("Producto y stock actualizados.");
    setEditing(null);
    load();
  }

  async function changeMedia(event: ChangeEvent<HTMLInputElement>, kind: "image" | "image2") {
    const file = event.target.files?.[0];
    if (!editing || !file) return;
    setUploading(true);
    const success = await upload(editing.id, file, kind);
    setUploading(false);
    if (success) { setMessage(`${kind === "image" ? "Foto 1" : "Foto 2"} cargada correctamente.`); setEditing(null); load(); }
  }

  async function deleteProduct() {
    if (!supabase || !editing) return;
    setUploading(true);
    const mediaPaths = [editing.image_url, editing.image_url_2].flatMap((url) => {
      if (!url || !url.includes("/product-media/")) return [];
      return [decodeURIComponent(url.split("/product-media/")[1].split("?")[0])];
    });
    if (mediaPaths.length) await supabase.storage.from("product-media").remove(mediaPaths);
    const variants = await supabase.from("product_variants").delete().eq("product_id", editing.id);
    if (variants.error) { setUploading(false); return setMessage(`No se pudo borrar el stock: ${variants.error.message}`); }
    const result = await supabase.from("products").delete().eq("id", editing.id);
    setUploading(false);
    if (result.error) return setMessage(`No se pudo borrar el producto: ${result.error.message}`);
    setMessage(`${editing.name} fue borrado completamente.`);
    setConfirmDelete(false);
    setEditing(null);
    load();
  }

  async function deleteMedia(kind: "image" | "image2") {
    if (!supabase || !editing) return;
    const field = kind === "image" ? "image_url" : "image_url_2";
    const url = editing[field];
    setUploading(true);
    if (url?.includes("/product-media/")) {
      const path = decodeURIComponent(url.split("/product-media/")[1].split("?")[0]);
      const removed = await supabase.storage.from("product-media").remove([path]);
      if (removed.error) { setUploading(false); return setMessage(`No se pudo borrar la foto: ${removed.error.message}`); }
    }
    const result = await supabase.from("products").update({ [field]: null }).eq("id", editing.id);
    setUploading(false);
    if (result.error) return setMessage(`No se pudo quitar la foto: ${result.error.message}`);
    setMessage(`${kind === "image" ? "Foto 1" : "Foto 2"} eliminada.`);
    setConfirmMedia(null);
    setEditing(null);
    load();
  }

  async function addSize() {
    if (!supabase || !editing || !sizeToAdd) return;
    if (editing.product_variants.some((variant) => variant.size === sizeToAdd)) return setMessage("Ese talle ya está cargado.");
    setUploading(true);
    const result = await supabase.from("product_variants").insert({ product_id: editing.id, size: sizeToAdd, stock: 0 });
    setUploading(false);
    if (result.error) return setMessage(`No se pudo agregar el talle: ${result.error.message}`);
    setMessage(`Talle ${sizeToAdd} agregado con stock 0.`);
    setSizeToAdd("");
    setEditing(null);
    load();
  }

  async function removeSize(variant: Variant) {
    if (!supabase || !editing) return;
    setUploading(true);
    const result = await supabase.from("product_variants").delete().eq("id", variant.id);
    setUploading(false);
    if (result.error) return setMessage(`No se pudo quitar el talle: ${result.error.message}`);
    setMessage(`Talle ${variant.size} eliminado.`);
    setEditing(null);
    load();
  }

  if (!isAdmin) return <main className="admin"><section className="login"><p>PROARQUEROS / ADMIN</p><h1>Panel privado</h1><form onSubmit={login}><label>Usuario<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required /></label><label>Contraseña<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label><button>Ingresar</button></form><small>{message || "Ingresá con tu usuario administrador."}</small></section></main>;
  const filtered = products.filter((product) => !onlyOutlet || product.is_outlet).filter((product) => [product.name, product.brands[0]?.name ?? "", ...product.product_variants.map((variant) => variant.size)].join(" ").toLocaleLowerCase("es-AR").includes(search.toLocaleLowerCase("es-AR"))).sort((a, b) => Number(totalStock(a) === 0) - Number(totalStock(b) === 0) || a.name.localeCompare(b.name, "es", { numeric: true }));
  return <main className="admin"><header><p>PROARQUEROS / ADMIN</p><h1>Stock y catálogo</h1><button onClick={() => supabase?.auth.signOut().then(load)}>Cerrar sesión</button></header><p className="status">{message}</p><section className="summary summary-outlet"><b>{products.length}<small>productos</small></b><b>{products.reduce((total, product) => total + product.product_variants.reduce((sum, variant) => sum + variant.stock, 0), 0)}<small>unidades</small></b><b>{products.filter((product) => totalStock(product) === 0).length}<small>sin stock</small></b><b>{products.filter((product) => product.is_outlet).length}<small>en outlet</small></b></section><section className="product-form"><h2>Agregar producto</h2><form onSubmit={createProduct}><label>Nombre<input name="name" required placeholder="Ej. Guante modelo X" /></label><label>Marca<select name="brand_id" required defaultValue=""><option value="" disabled>Elegí una marca</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label><label>Categoría<select name="category_id" required value={createCategory} onChange={(event) => setCreateCategory(event.target.value)}><option value="" disabled>Elegí una categoría</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Tipo<select name="audience" value={createAudience} onChange={(event) => setCreateAudience(event.target.value)}><option>Adulto</option><option>Junior</option></select></label><fieldset className="wide stock-guide"><legend>Stock {sizesFor(categories.find((category) => category.id === createCategory)?.name ?? "", createAudience)[0] === "Único" ? "" : "por talle"}</legend><p>{sizesFor(categories.find((category) => category.id === createCategory)?.name ?? "", createAudience)[0] === "Único" ? "Este producto no lleva talle." : "Cargá la cantidad disponible en cada talle."}</p><div>{sizesFor(categories.find((category) => category.id === createCategory)?.name ?? "", createAudience).map((size) => <label key={size}>{size === "Único" ? "Cantidad" : `Talle ${size}`}<input name={`stock_${size}`} type="number" min="0" step="1" defaultValue="0" /></label>)}</div></fieldset><label>Precio de lista en 3 cuotas<input name="price3" type="number" min="0" placeholder="0" /></label><label>Precio contado / transferencia<input name="price" type="number" min="0" placeholder="0" /></label><fieldset className="wide outlet-block"><legend>Outlet</legend><label className="checkbox"><input name="is_outlet" type="checkbox" />Mandar al Outlet</label><label>Precio anterior (opcional, se muestra tachado)<input name="compare_price" type="number" min="0" placeholder="0" /></label></fieldset><label>Foto 1 del producto<input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" /></label><label>Foto 2 del producto<input name="photo2" type="file" accept="image/jpeg,image/png,image/webp,image/avif" /></label><label className="wide">Descripción<textarea name="description" rows={3} placeholder="Detalle breve del producto" /></label><button disabled={uploading}>{uploading ? "Cargando…" : "Crear producto y cargar foto"}</button></form></section>{editing ? <div className="editor-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setConfirmDelete(false); setEditing(null); } }}><section className="product-editor product-editor-modal" role="dialog" aria-modal="true" aria-label={`Editar ${editing.name}`}><div className="editor-title"><div><p>EDITAR PRODUCTO Y STOCK</p><h2>{editing.name}</h2><small>{editing.brands[0]?.name ?? "Sin marca"}</small></div><button type="button" className="modal-close" onClick={() => { setConfirmDelete(false); setEditing(null); }} aria-label="Cerrar">×</button></div><div className="danger-zone danger-zone-top"><strong>Eliminar producto</strong><p>Borra este producto, su stock y la imagen cargada.</p>{confirmDelete ? <div className="delete-confirm"><span>¿Seguro que querés borrar “{editing.name}” definitivamente?</span><div className="delete-actions"><button type="button" className="delete-cancel" onClick={() => setConfirmDelete(false)}>Cancelar</button><button type="button" className="delete-product" onClick={deleteProduct} disabled={uploading}>{uploading ? "Borrando…" : "Sí, borrar definitivamente"}</button></div></div> : <button type="button" className="delete-product" onClick={() => setConfirmDelete(true)}>BORRAR PRODUCTO</button>}</div><form onSubmit={updateProduct}><label>Nombre<input name="name" defaultValue={editing.name} required /></label><label>Marca<select name="brand_id" defaultValue={editing.brand_id ?? ""}>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label><label>Categoría<select name="category_id" defaultValue={editing.category_id ?? ""}>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Tipo<select name="audience" defaultValue={editing.audience}><option>Adulto</option><option>Junior</option></select></label><label>Precio de lista en 3 cuotas<input name="price3" type="number" defaultValue={editing.price_3_installments_ars ?? ""} /></label><label>Precio contado / transferencia<input name="price" type="number" defaultValue={editing.price_cash_ars ?? ""} /></label><label className="checkbox"><input name="active" type="checkbox" defaultChecked={editing.active} />Producto activo</label><fieldset className="wide outlet-block"><legend>Outlet</legend><label className="checkbox"><input name="is_outlet" type="checkbox" defaultChecked={Boolean(editing.is_outlet)} />Mandar al Outlet</label><label>Precio anterior (opcional, se muestra tachado)<input name="compare_price" type="number" min="0" defaultValue={editing.compare_at_price_ars ?? ""} /></label></fieldset><fieldset className="wide stock-guide edit-stock"><legend>{categories.find((category) => category.id === editing.category_id)?.name === "Accesorios" || categories.find((category) => category.id === editing.category_id)?.name === "Pelotas" ? "Stock" : "Stock por talle"}</legend><p>{categories.find((category) => category.id === editing.category_id)?.name === "Accesorios" || categories.find((category) => category.id === editing.category_id)?.name === "Pelotas" ? "Este producto no lleva talle." : "Modificá la cantidad disponible. Los cambios se guardan junto con el producto."}</p><div>{[...editing.product_variants].sort(sizeOrder).map((variant) => <label key={variant.id} className="variant-editor"><span>{variant.size === "Único" ? "Cantidad" : `Talle ${variant.size}`}</span><input name={`edit_variant_${variant.id}`} type="number" min="0" step="1" defaultValue={variant.stock} /><button type="button" className="remove-size" onClick={() => removeSize(variant)} disabled={uploading}>Quitar talle</button></label>)}</div><div className="size-manager"><label>Agregar talle<select value={sizeToAdd} onChange={(event) => setSizeToAdd(event.target.value)}><option value="">Elegí un talle</option>{editingSizes.filter((size) => !editing.product_variants.some((variant) => variant.size === size)).map((size) => <option key={size} value={size}>{size}</option>)}</select></label><button type="button" className="add-size" onClick={addSize} disabled={!sizeToAdd || uploading}>Agregar talle</button></div></fieldset><label className="wide">Descripción<textarea name="description" rows={3} defaultValue={editing.description ?? ""} /></label><button className="save-product">Guardar producto y stock</button></form><div className="media-tools"><div className="media-card"><div className="media-card-heading"><span>FOTO 1</span><b>Principal</b></div>{editing.image_url ? <img src={editing.image_url} alt={`Foto de ${editing.name}`} /> : <span>Sin foto</span>}<label className="upload">{uploading ? "Cargando…" : "Cambiar foto"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => changeMedia(event, "image")} disabled={uploading} /></label>{editing.image_url ? (confirmMedia === "image" ? <div className="media-delete-confirm"><span>¿Eliminar Foto 1?</span><button type="button" className="delete-cancel" onClick={() => setConfirmMedia(null)}>Cancelar</button><button type="button" className="delete-photo" onClick={() => deleteMedia("image")} disabled={uploading}>Eliminar</button></div> : <button type="button" className="delete-photo" onClick={() => setConfirmMedia("image")}>Eliminar foto</button>) : null}</div><div className="media-card"><div className="media-card-heading"><span>FOTO 2</span><b>Secundaria</b></div>{editing.image_url_2 ? <img src={editing.image_url_2} alt={`Foto 2 de ${editing.name}`} /> : <span>Sin foto 2</span>}<label className="upload">{uploading ? "Cargando…" : "Cambiar foto 2"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => changeMedia(event, "image2")} disabled={uploading} /></label>{editing.image_url_2 ? (confirmMedia === "image2" ? <div className="media-delete-confirm"><span>¿Eliminar Foto 2?</span><button type="button" className="delete-cancel" onClick={() => setConfirmMedia(null)}>Cancelar</button><button type="button" className="delete-photo" onClick={() => deleteMedia("image2")} disabled={uploading}>Eliminar</button></div> : <button type="button" className="delete-photo" onClick={() => setConfirmMedia("image2")}>Eliminar foto</button>) : null}</div></div></section></div> : null}<section className="catalog"><div className="catalog-toolbar"><div><h2>Productos</h2><small>{filtered.length} resultados · los productos sin stock aparecen al final</small></div><label>Buscar producto<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre, marca o talle" /></label><label className="checkbox outlet-filter"><input type="checkbox" checked={onlyOutlet} onChange={(event) => setOnlyOutlet(event.target.checked)} />Ver solo Outlet</label></div>{filtered.map((product) => <article key={product.id} className={`catalog-product${totalStock(product) === 0 ? " no-stock" : ""}`} onClick={() => { setConfirmDelete(false); setEditing(product); }}><div><b>{product.name}</b>{product.is_outlet ? <strong className="outlet-label">OUTLET</strong> : null}{totalStock(product) === 0 ? <strong className="no-stock-label">SIN STOCK</strong> : null}<small>{product.brands[0]?.name ?? "Sin marca"} · {[...product.product_variants].sort(sizeOrder).map((variant) => variant.size === "Único" ? `Stock: ${variant.stock}` : `${variant.size}: ${variant.stock}`).join(" · ")}</small></div><button type="button" className="secondary" onClick={(event) => { event.stopPropagation(); setConfirmDelete(false); setEditing(product); }}>Editar producto y stock</button></article>)}</section></main>;
}
