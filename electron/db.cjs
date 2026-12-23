const fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
function openDB(filename){fs.mkdirSync(path.dirname(filename),{recursive:true});const db=new DatabaseSync(filename);db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000;
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,path TEXT UNIQUE NOT NULL,name TEXT,title TEXT,category TEXT,platform TEXT,ext TEXT,size INTEGER,mtime REAL,sha256 TEXT,game INTEGER DEFAULT 0,favorite INTEGER DEFAULT 0,seen TEXT,quarantined INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS files_cat ON files(category,platform);CREATE INDEX IF NOT EXISTS files_size ON files(size);CREATE INDEX IF NOT EXISTS files_hash ON files(sha256);CREATE INDEX IF NOT EXISTS files_game ON files(game);
CREATE INDEX IF NOT EXISTS files_name ON files(name,platform);
CREATE INDEX IF NOT EXISTS files_summary ON files(category,platform,size,game,favorite) WHERE quarantined=0;
CREATE TABLE IF NOT EXISTS artwork(id TEXT PRIMARY KEY,path TEXT);
CREATE TABLE IF NOT EXISTS art_overrides(target TEXT PRIMARY KEY,path TEXT,source TEXT,url TEXT,updated TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
CREATE TABLE IF NOT EXISTS operations(id INTEGER PRIMARY KEY AUTOINCREMENT,date TEXT,type TEXT,title TEXT,details TEXT,undo TEXT,status TEXT DEFAULT 'ok');
CREATE TABLE IF NOT EXISTS launchers(id TEXT PRIMARY KEY,name TEXT,path TEXT,args TEXT DEFAULT '',platform TEXT DEFAULT '',kind TEXT DEFAULT 'emulator',cwd TEXT,metadata TEXT DEFAULT '{}');
CREATE TABLE IF NOT EXISTS catalog(key TEXT PRIMARY KEY,value TEXT,updated TEXT);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,type TEXT,status TEXT,progress REAL DEFAULT 0,message TEXT,detail TEXT,updated TEXT);
CREATE TABLE IF NOT EXISTS portmeta(id TEXT PRIMARY KEY,value TEXT);
CREATE TABLE IF NOT EXISTS platform_overrides(path TEXT PRIMARY KEY,platform TEXT);`);return db;}
function getSetting(db,k,fallback){const r=db.prepare('SELECT value FROM settings WHERE key=?').get(k);try{return r?JSON.parse(r.value):fallback;}catch{return fallback;}}
function setSetting(db,k,v){db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(k,JSON.stringify(v));}
function log(db,type,title,details={},undo=null){const r=db.prepare('INSERT INTO operations(date,type,title,details,undo) VALUES(?,?,?,?,?)').run(new Date().toISOString(),type,title,JSON.stringify(details),undo?JSON.stringify(undo):null);return Number(r.lastInsertRowid);}
module.exports={openDB,getSetting,setSetting,log};
