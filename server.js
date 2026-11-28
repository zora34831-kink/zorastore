import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import pg from "pg";

const { Pool } = pg;
const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: false }
}) : null;
const sessions = new Map();
const WA_NUMBER = process.env.ADMIN_WHATSAPP || "6285783231584";

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(root, "public")));

async function dbReady() {
  if (!pool) throw new Error("DATABASE_URL belum dikonfigurasi.");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS games (
      id BIGSERIAL PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Lainnya', description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '', fields JSONB NOT NULL DEFAULT '[{"key":"userId","label":"User ID","required":true}]',
      active BOOLEAN NOT NULL DEFAULT true, sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS products (
      id BIGSERIAL PRIMARY KEY, game_id BIGINT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'Diamond', price BIGINT NOT NULL CHECK(price >= 0),
      promo_price BIGINT CHECK(promo_price IS NULL OR promo_price >= 0),
      promo_label TEXT NOT NULL DEFAULT '', active BOOLEAN NOT NULL DEFAULT true,
      sort_order INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS store_settings (
      key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS orders (
      id BIGSERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, game_name TEXT NOT NULL,
      product_name TEXT NOT NULL, amount BIGINT NOT NULL, customer_data JSONB NOT NULL,
      status TEXT NOT NULL DEFAULT 'Menunggu Pembayaran', payment_method TEXT NOT NULL DEFAULT 'QRIS',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query("INSERT INTO store_settings(key,value) VALUES ('whatsapp',$1) ON CONFLICT(key) DO NOTHING", [WA_NUMBER]);
}
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
function requireAdmin(req,res,next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  const session = token && sessions.get(token);
  if (!session || session.expires < Date.now()) return res.status(401).json({ error: "Silakan login admin." });
  next();
}
app.get("/api/health", asyncRoute(async (_req,res) => {
  if (!pool) return res.status(503).json({ok:false,service:"ZORASTORE",database:"not_configured"});
  await pool.query("SELECT 1");
  res.json({ok:true,service:"ZORASTORE",database:"connected"});
}));
app.get("/api/catalog", asyncRoute(async (_req,res) => {
  await dbReady();
  const { rows } = await pool.query(`
    SELECT g.id,g.slug,g.name,g.category,g.description,g.image_url,g.fields,
      COALESCE(json_agg(json_build_object('id',p.id,'name',p.name,'kind',p.kind,'price',p.price,'promoPrice',p.promo_price,'promoLabel',p.promo_label) ORDER BY p.sort_order,p.id)
      FILTER (WHERE p.id IS NOT NULL AND p.active), '[]') AS products
    FROM games g LEFT JOIN products p ON p.game_id=g.id
    WHERE g.active GROUP BY g.id ORDER BY g.sort_order,g.id
  `);
  res.json({games:rows});
}));
app.get("/api/payment-info", asyncRoute(async (_req,res) => { await dbReady(); const {rows}=await pool.query("SELECT key,value FROM store_settings WHERE key IN ('qris_image_url','whatsapp')"); const s=Object.fromEntries(rows.map(x=>[x.key,x.value])); res.json({qrisImageUrl:s.qris_image_url||"",whatsapp:s.whatsapp||WA_NUMBER}); }));
app.get("/api/orders/:code", asyncRoute(async (req,res) => { await dbReady(); const {rows}=await pool.query("SELECT code,game_name,product_name,amount,status,created_at FROM orders WHERE code=$1",[req.params.code.toUpperCase()]); if(!rows[0]) return res.status(404).json({error:"Pesanan tidak ditemukan."}); res.json({order:rows[0]}); }));
app.post("/api/orders", asyncRoute(async (req,res) => {
  await dbReady();
  const { productId, customerData = {} } = req.body || {};
  if (!productId || typeof customerData !== "object" || Array.isArray(customerData)) return res.status(400).json({error:"Data pesanan tidak lengkap."});
  const { rows } = await pool.query(`SELECT p.*,g.name AS game_name,g.fields FROM products p JOIN games g ON g.id=p.game_id WHERE p.id=$1 AND p.active AND g.active`,[productId]);
  const p = rows[0];
  if (!p) return res.status(404).json({error:"Produk tidak tersedia."});
  const fields = Array.isArray(p.fields) ? p.fields : [];
  for (const f of fields) if (f.required && !String(customerData[f.key] || "").trim()) return res.status(400).json({error:f.label+" wajib diisi."});
  const amount = p.promo_price ?? p.price;
  const code = "ZS-" + crypto.randomBytes(4).toString("hex").toUpperCase();
  const result = await pool.query("INSERT INTO orders(code,game_name,product_name,amount,customer_data) VALUES($1,$2,$3,$4,$5) RETURNING code,game_name,product_name,amount,status,created_at",
    [code,p.game_name,p.name,amount,customerData]);
  const order = result.rows[0];
  const settings = await pool.query("SELECT value FROM store_settings WHERE key='whatsapp'");
  const wa = settings.rows[0]?.value || WA_NUMBER;
  const message = ["Halo Admin ZORASTORE, saya ingin konfirmasi pesanan.","Nomor Pesanan: "+order.code,"Game: "+order.game_name,"Produk: "+order.product_name,"Total: Rp"+Number(order.amount).toLocaleString("id-ID"),...Object.entries(customerData).map(([k,v])=>k+": "+v),"Saya akan mengirim bukti pembayaran QRIS."].join("\n");
  res.status(201).json({order,whatsappUrl:"https://wa.me/"+wa+"?text="+encodeURIComponent(message)});
}));
app.post("/api/admin/login", asyncRoute(async (req,res) => {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return res.status(503).json({error:"ADMIN_PASSWORD belum disetel di hosting."});
  const supplied = String(req.body?.password || "");
  const a=Buffer.from(supplied), b=Buffer.from(expected);
  if (a.length!==b.length || !crypto.timingSafeEqual(a,b)) return res.status(401).json({error:"Password admin salah."});
  const token=crypto.randomBytes(32).toString("hex");
  sessions.set(token,{expires:Date.now()+12*60*60*1000});
  res.json({token,expiresIn:43200});
}));
app.get("/api/admin/games", requireAdmin, asyncRoute(async (_req,res) => {
  await dbReady(); const {rows}=await pool.query("SELECT * FROM games ORDER BY sort_order,id"); res.json({games:rows});
}));
app.post("/api/admin/games", requireAdmin, asyncRoute(async (req,res) => {
  await dbReady(); const {slug,name,category,description,image_url,fields,active,sort_order}=req.body;
  if(!slug||!name) return res.status(400).json({error:"Slug dan nama game wajib diisi."});
  const {rows}=await pool.query("INSERT INTO games(slug,name,category,description,image_url,fields,active,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
    [slug.toLowerCase().replace(/[^a-z0-9-]/g,"-"),name,category||"Lainnya",description||"",image_url||"",JSON.stringify(fields||[{key:"userId",label:"User ID",required:true}]),active!==false,Number(sort_order)||0]);
  res.status(201).json({game:rows[0]});
}));
app.put("/api/admin/games/:id", requireAdmin, asyncRoute(async (req,res) => {
  await dbReady(); const b=req.body;
  const {rows}=await pool.query("UPDATE games SET name=COALESCE($2,name),category=COALESCE($3,category),description=COALESCE($4,description),image_url=COALESCE($5,image_url),fields=COALESCE($6,fields),active=COALESCE($7,active),sort_order=COALESCE($8,sort_order) WHERE id=$1 RETURNING *",
    [req.params.id,b.name??null,b.category??null,b.description??null,b.image_url??null,b.fields?JSON.stringify(b.fields):null,b.active??null,b.sort_order??null]);
  if(!rows[0]) return res.status(404).json({error:"Game tidak ditemukan."}); res.json({game:rows[0]});
}));
app.delete("/api/admin/games/:id", requireAdmin, asyncRoute(async (req,res) => {
  await dbReady(); await pool.query("DELETE FROM games WHERE id=$1",[req.params.id]); res.json({ok:true});
}));
app.get("/api/admin/products", requireAdmin, asyncRoute(async (_req,res) => {
  await dbReady(); const {rows}=await pool.query("SELECT p.*,g.name AS game_name FROM products p JOIN games g ON g.id=p.game_id ORDER BY g.sort_order,p.sort_order,p.id"); res.json({products:rows});
}));
app.post("/api/admin/products", requireAdmin, asyncRoute(async (req,res) => {
  await dbReady(); const b=req.body;
  if(!b.game_id||!b.name||!Number.isFinite(Number(b.price))) return res.status(400).json({error:"Game, nama produk, dan harga wajib diisi."});
  const {rows}=await pool.query("INSERT INTO products(game_id,name,kind,price,promo_price,promo_label,active,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
    [b.game_id,b.name,b.kind||"Diamond",Number(b.price),b.promo_price===""||b.promo_price==null?null:Number(b.promo_price),b.promo_label||"",b.active!==false,Number(b.sort_order)||0]);
  res.status(201).json({product:rows[0]});
}));
app.put("/api/admin/products/:id", requireAdmin, asyncRoute(async (req,res) => {
  await dbReady(); const b=req.body;
  const {rows}=await pool.query("UPDATE products SET game_id=COALESCE($2,game_id),name=COALESCE($3,name),kind=COALESCE($4,kind),price=COALESCE($5,price),promo_price=$6,promo_label=COALESCE($7,promo_label),active=COALESCE($8,active),sort_order=COALESCE($9,sort_order) WHERE id=$1 RETURNING *",
    [req.params.id,b.game_id??null,b.name??null,b.kind??null,b.price??null,b.promo_price===undefined?null:(b.promo_price===""?null:b.promo_price),b.promo_label??null,b.active??null,b.sort_order??null]);
  if(!rows[0]) return res.status(404).json({error:"Produk tidak ditemukan."}); res.json({product:rows[0]});
}));
app.delete("/api/admin/products/:id", requireAdmin, asyncRoute(async (req,res) => {
  await dbReady(); await pool.query("DELETE FROM products WHERE id=$1",[req.params.id]); res.json({ok:true});
}));
app.get("/api/admin/orders", requireAdmin, asyncRoute(async (_req,res) => {
  await dbReady(); const {rows}=await pool.query("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200"); res.json({orders:rows});
}));
app.patch("/api/admin/orders/:id", requireAdmin, asyncRoute(async (req,res) => {
  const allowed=["Menunggu Pembayaran","Menunggu Konfirmasi","Pembayaran Diterima","Sedang Diproses","Berhasil","Dibatalkan"];
  if(!allowed.includes(req.body.status)) return res.status(400).json({error:"Status tidak valid."});
  await dbReady(); const {rows}=await pool.query("UPDATE orders SET status=$2 WHERE id=$1 RETURNING *",[req.params.id,req.body.status]);
  if(!rows[0]) return res.status(404).json({error:"Pesanan tidak ditemukan."}); res.json({order:rows[0]});
}));
app.get("/api/admin/settings", requireAdmin, asyncRoute(async (_req,res) => {
  await dbReady(); const {rows}=await pool.query("SELECT key,value FROM store_settings"); res.json({settings:Object.fromEntries(rows.map(x=>[x.key,x.value]))});
}));
app.put("/api/admin/settings", requireAdmin, asyncRoute(async (req,res) => {
  await dbReady();
  for(const [key,value] of Object.entries(req.body||{})) if(["whatsapp","qris_image_url","store_name"].includes(key)) await pool.query("INSERT INTO store_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",[key,String(value)]);
  res.json({ok:true});
}));
app.get("/admin", (_req,res)=>res.sendFile(path.join(root,"public","admin.html")));
app.get("/{*splat}", (_req,res)=>res.sendFile(path.join(root,"public","index.html")));
app.use((err,_req,res,_next)=>{console.error(err);res.status(500).json({error:err.message||"Terjadi kesalahan server."});});
app.listen(PORT,()=>console.log("ZORASTORE running on port "+PORT));
