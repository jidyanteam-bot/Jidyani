package com.ccsd.stock;

import android.content.Context;
import android.os.Build;
import android.util.Base64;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * This phone as the meeting point of the direct link, without any PC. Same protocol, documents and rules as the Windows
 * app (desktop-ccsd/link.js), so phones and PCs can join either one. Also works on the phone's own hotspot.
 */
final class Hub {

    static final int PORT = 47800;
    private static final int MAX = 64 * 1024 * 1024, URL64 = Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP;
    private static final long DAY = 86400000L;
    private static final List<String> COLS = Arrays.asList("days", "months", "products", "config", "users", "quality");
    private static final List<String> ADMIN_ONLY = Arrays.asList("products", "config", "users", "quality");
    private static final byte[] ASK = "ask".getBytes(StandardCharsets.US_ASCII);
    private static final SecureRandom RANDOM = new SecureRandom();
    private static Hub instance;

    private static final class Doc {
        final String id; final Object v; final long at, rev;
        Doc(String id, Object v, long at, long rev) { this.id = id; this.v = v; this.at = at; this.rev = rev; }
    }
    private static final class Bad { int n; long at; }
    static final class Fail extends Exception { Fail(String code) { super(code); } }

    private final File dir;
    private final Map<String, Doc> docs = new LinkedHashMap<>();
    private final Map<String, JSONObject> devices = new LinkedHashMap<>();
    private final Map<String, Bad> bad = new HashMap<>();
    private final Map<String, Boolean> seen = new LinkedHashMap<String, Boolean>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Boolean> e) { return size() > 50000; }
    };
    private JSONObject meta;
    private long seq;
    private ServerSocket server;
    private DatagramSocket udp;
    private ExecutorService pool;
    volatile Runnable onChange = () -> { };

    Hub(File dir) {
        this.dir = dir;
        try { meta = new JSONObject(read(new File(dir, "link.json"))); } catch (Exception e) { meta = null; }
    }
    static synchronized Hub get(Context c) {
        if (instance == null) instance = new Hub(new File(c.getApplicationContext().getFilesDir(), "link"));
        return instance;
    }

    /* ---------- helpers ---------- */
    private static String read(File f) throws IOException { return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8); }
    private static void writeSafe(File f, String text) throws IOException {
        File tmp = new File(f.getPath() + ".tmp");
        Files.write(tmp.toPath(), text.getBytes(StandardCharsets.UTF_8));
        Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING);
    }
    static String sha(String s) {
        try {
            StringBuilder b = new StringBuilder(64);
            for (byte x : MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))) b.append(Character.forDigit((x >> 4) & 15, 16)).append(Character.forDigit(x & 15, 16));
            return b.toString();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
    static String hashPw(String pw, String salt) {
        String h = sha(salt + ":" + pw);
        for (int i = 0; i < 3000; i++) h = sha(h + salt);
        return h;
    }
    private static String random(int n) { byte[] b = new byte[n]; RANDOM.nextBytes(b); return Base64.encodeToString(b, URL64); }
    private SecretKeySpec key() throws JSONException { return new SecretKeySpec(Base64.decode(meta.getString("key"), URL64), "AES"); }
    private static Cipher cipher(int mode, SecretKeySpec key, byte[] iv, byte[] aad) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(mode, key, new GCMParameterSpec(128, iv));
        c.updateAAD(aad);
        return c;
    }
    private File file(String c, String id) { return new File(new File(dir, c), sha(id).substring(0, 32) + ".json"); }
    private void saveMeta() throws Fail { try { writeSafe(new File(dir, "link.json"), meta.toString()); } catch (IOException e) { throw new Fail("DISK"); } }
    synchronized boolean enabled() { return meta != null; }
    synchronized boolean running() { return server != null; }

    private static List<String> addresses() {
        List<String> out = new ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.getName().startsWith("rmnet") || n.getName().startsWith("ccmni")) continue; // not the mobile operator's network
                for (InterfaceAddress a : n.getInterfaceAddresses()) {
                    InetAddress ip = a.getAddress();
                    if (ip instanceof Inet4Address && Link.isPrivate(ip.getAddress())) out.add(n.getName().startsWith("wlan") || n.getName().startsWith("ap") ? 0 : out.size(), ip.getHostAddress());
                }
            }
        } catch (Exception ignored) { /* no network right now */ }
        return out;
    }

    /* ---------- life ---------- */
    synchronized void start() throws Exception {
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("dir");
        docs.clear();
        for (String c : COLS) {
            File d = new File(dir, c);
            d.mkdirs();
            File[] all = d.listFiles((x, n) -> n.endsWith(".json"));
            if (all != null) for (File f : all) {
                try {
                    JSONObject o = new JSONObject(read(f));
                    docs.put(c + "/" + o.getString("id"), new Doc(o.getString("id"), o.get("v"), o.getLong("at"), o.getLong("rev")));
                    seq = Math.max(seq, o.getLong("rev"));
                } catch (Exception ignored) { /* a damaged copy is uploaded again by the next device */ }
            }
        }
        if (meta == null) {
            meta = new JSONObject().put("id", random(9)).put("key", random(32)).put("accounts", new JSONObject()).put("tokens", new JSONObject());
            saveMeta();
        }
        if (server != null) return;
        int port = meta.optInt("port", PORT);
        for (int n = 0; ; n++) {
            ServerSocket s = new ServerSocket();
            try {
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress("0.0.0.0", port + n), 50);
                server = s;
                if (meta.optInt("port") != port + n) { meta.put("port", port + n); saveMeta(); }
                break;
            } catch (IOException e) { s.close(); if (n > 8) throw e; }
        }
        pool = new ThreadPoolExecutor(0, 48, 30, TimeUnit.SECONDS, new SynchronousQueue<>());
        final ServerSocket s = server;
        new Thread(() -> accept(s), "hub").start();
        try {
            udp = new DatagramSocket(null);
            udp.setReuseAddress(true);
            udp.bind(new InetSocketAddress(PORT));
            final DatagramSocket u = udp;
            new Thread(() -> answerFinders(u), "hub-find").start();
        } catch (IOException e) { udp = null; } // the code still carries the address
    }
    private void accept(ServerSocket s) {
        while (!s.isClosed()) {
            Socket c = null;
            try {
                c = s.accept();
                if (!Link.isPrivate(c.getInetAddress().getAddress())) { c.close(); continue; }
                final Socket x = c;
                pool.execute(() -> serve(x));
            } catch (Exception e) { close(c); } // stopping, or too many at once: the device asks again
        }
    }
    private void answerFinders(DatagramSocket u) {
        byte[] b = new byte[200];
        while (!u.isClosed()) {
            try {
                DatagramPacket p = new DatagramPacket(b, b.length);
                u.receive(p);
                String reply;
                synchronized (this) {
                    if (meta == null || !Link.isPrivate(p.getAddress().getAddress()) || !("CCSD?" + meta.getString("id")).equals(new String(b, 0, p.getLength(), StandardCharsets.US_ASCII))) continue;
                    reply = "CCSD!" + meta.getString("id") + ":" + meta.getInt("port");
                }
                byte[] r = reply.getBytes(StandardCharsets.US_ASCII);
                u.send(new DatagramPacket(r, r.length, p.getAddress(), p.getPort()));
            } catch (Exception ignored) { /* stopping */ }
        }
    }
    private static void close(java.io.Closeable c) { try { if (c != null) c.close(); } catch (IOException ignored) { /* closed */ } }
    synchronized void close() {
        close(server); if (udp != null) udp.close(); if (pool != null) pool.shutdownNow();
        server = null; udp = null; pool = null; notifyAll();
    }
    /** Stops and forgets the link. The data itself stays in the app's own database on every device. */
    synchronized void stop() {
        close();
        for (String c : COLS) { File[] all = new File(dir, c).listFiles(); if (all != null) for (File f : all) f.delete(); }
        new File(dir, "link.json").delete();
        meta = null; docs.clear(); devices.clear();
    }
    /** New key: every linked device must scan the code again. */
    synchronized void rotate() throws Exception { meta.put("key", random(32)).put("tokens", new JSONObject()); devices.clear(); saveMeta(); }
    synchronized Object info() throws JSONException {
        if (meta == null) return JSONObject.NULL;
        List<JSONObject> d = new ArrayList<>(devices.values());
        d.sort((a, b) -> Long.compare(b.optLong("at"), a.optLong("at")));
        return new JSONObject().put("link", new JSONObject().put("id", meta.getString("id")).put("key", meta.getString("key")).put("hosts", new JSONArray(addresses())).put("port", meta.getInt("port")))
                .put("name", Build.MODEL).put("running", server != null).put("devices", new JSONArray(d.subList(0, Math.min(20, d.size()))));
    }

    /* ---------- one connection, one question ---------- */
    private void serve(Socket c) {
        try (Socket s = c) {
            s.setSoTimeout(15000);
            InputStream in = s.getInputStream();
            StringBuilder head = new StringBuilder();
            while (head.length() < 16384 && (head.length() < 4 || !"\r\n\r\n".contentEquals(head.subSequence(head.length() - 4, head.length())))) {
                int b = in.read();
                if (b < 0) return;
                head.append((char) b);
            }
            int length = -1;
            for (String h : head.toString().split("\r\n")) if (h.toLowerCase(java.util.Locale.ROOT).startsWith("content-length:")) length = Integer.parseInt(h.substring(15).trim());
            if (!head.toString().startsWith("POST /ccsd ") || length < 28 || length > MAX) { reply(s, 404, new byte[0]); return; }
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            byte[] buf = new byte[32768];
            while (body.size() < length) { int n = in.read(buf, 0, Math.min(buf.length, length - body.size())); if (n < 0) return; body.write(buf, 0, n); }
            byte[] raw = body.toByteArray(), iv = Arrays.copyOf(raw, 12);
            SecretKeySpec key;
            JSONObject msg;
            synchronized (this) { if (meta == null) return; key = key(); }
            try { msg = new JSONObject(new String(cipher(Cipher.DECRYPT_MODE, key, iv, ASK).doFinal(raw, 12, raw.length - 12), StandardCharsets.UTF_8)); } catch (Exception e) { reply(s, 403, new byte[0]); return; }
            synchronized (this) { if (seen.put(Base64.encodeToString(iv, Base64.NO_WRAP), true) != null) { reply(s, 409, new byte[0]); return; } } // a recorded message played again
            byte[] out = answer(msg, false).getBytes(StandardCharsets.UTF_8), iv2 = new byte[12];
            RANDOM.nextBytes(iv2);
            byte[] sealed = cipher(Cipher.ENCRYPT_MODE, key, iv2, iv).doFinal(out), all = Arrays.copyOf(iv2, 12 + sealed.length); // bound to the question
            System.arraycopy(sealed, 0, all, 12, sealed.length);
            reply(s, 200, all);
        } catch (Exception ignored) { /* the device left; it asks again */ }
    }
    private static void reply(Socket s, int status, byte[] body) throws IOException {
        OutputStream o = s.getOutputStream();
        o.write(("HTTP/1.1 " + status + " -\r\nContent-Type: application/octet-stream\r\nCache-Control: no-store\r\nContent-Length: " + body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        o.write(body);
        o.flush();
    }

    /** "local" is this phone's own screen. */
    String answer(JSONObject m, boolean local) {
        try {
            Object v = call(m, local);
            return new JSONObject().put("v", v == null ? JSONObject.NULL : v).toString();
        } catch (Fail e) {
            return "{\"err\":\"" + e.getMessage() + "\"}";
        } catch (Exception e) {
            Log.w("CCSD", "hub", e);
            return "{\"err\":\"HTTP500\"}";
        }
    }
    private long bump() { seq = Math.max(seq + 1, System.currentTimeMillis()); return seq; }
    private JSONObject role(String u) { Doc d = docs.get("users/" + u); return d != null && d.v instanceof JSONObject ? (JSONObject) d.v : null; }
    private JSONObject token(String u) throws Exception {
        JSONObject tokens = meta.getJSONObject("tokens");
        String oldest = null; int n = 0;
        for (Iterator<String> i = tokens.keys(); i.hasNext(); ) {
            String k = i.next();
            if (!u.equals(tokens.getJSONObject(k).getString("u"))) continue;
            n++;
            if (oldest == null || tokens.getJSONObject(k).getLong("at") < tokens.getJSONObject(oldest).getLong("at")) oldest = k;
        }
        if (n >= 20) tokens.remove(oldest);
        String t = random(32);
        tokens.put(sha(t), new JSONObject().put("u", u).put("at", System.currentTimeMillis()));
        saveMeta();
        return new JSONObject().put("idToken", t).put("refreshToken", "-").put("expiresIn", String.valueOf(3650L * 86400));
    }
    private void account(String u, String p) throws Exception {
        if (!u.matches("[a-z0-9_.-]{3,24}") || p.length() < 4) throw new Fail("WEAK_PASSWORD");
        String salt = sha(random(32)).substring(0, 32);
        meta.getJSONObject("accounts").put(u, new JSONObject().put("salt", salt).put("hash", hashPw(p, salt)));
        saveMeta();
    }

    private synchronized Object call(JSONObject m, boolean local) throws Exception {
        if (meta == null) throw new Fail("OFFLINE");
        JSONObject accounts = meta.getJSONObject("accounts"), tokens = meta.getJSONObject("tokens");
        long now = System.currentTimeMillis();
        String op = m.optString("op"), c = m.optString("c"), id = m.optString("id");
        if (!local && !(Math.abs(now - m.optLong("now")) < DAY)) throw new Fail("CLOCK");
        JSONObject tok = local ? null : tokens.optJSONObject(sha(m.optString("t")));
        String who = tok == null ? null : tok.getString("u");
        JSONObject me = who == null ? null : role(who);
        boolean admin = local || me != null && "admin".equals(me.optString("role"));
        if (me != null && me.optBoolean("disabled")) throw new Fail("USER_DISABLED");
        if (who != null) {
            String name = m.optString("d");
            devices.put(name + "|" + who, new JSONObject().put("name", name.substring(0, Math.min(60, name.length()))).put("user", who).put("at", now));
        }

        switch (op) {
            case "signInWithPassword": {
                String u = m.optString("u");
                JSONObject a = accounts.optJSONObject(u);
                Bad b = bad.get(u);
                if (b != null && b.n >= 8 && now - b.at < 300000) throw new Fail("TOO_MANY_ATTEMPTS");
                String h = hashPw(m.optString("p"), a == null ? "-" : a.getString("salt"));
                if (a == null || !MessageDigest.isEqual(h.getBytes(StandardCharsets.US_ASCII), a.getString("hash").getBytes(StandardCharsets.US_ASCII))) {
                    if (b == null || now - b.at >= 300000) { b = new Bad(); if (bad.size() > 1000) bad.clear(); bad.put(u, b); }
                    b.n++; b.at = now;
                    throw new Fail("INVALID_LOGIN_CREDENTIALS");
                }
                bad.remove(u);
                JSONObject r = role(u);
                if (r != null && r.optBoolean("disabled")) throw new Fail("USER_DISABLED");
                return token(u);
            }
            case "signUp":
                if (accounts.has(m.optString("u"))) throw new Fail("EMAIL_EXISTS");
                if (!admin) throw new Fail("LINK_SIGNUP");
                account(m.optString("u"), m.optString("p"));
                return m.optBoolean("keep") ? token(m.optString("u")) : new JSONObject();
            case "enrol": // accounts that already exist on this phone keep their passwords
                if (!local) throw new Fail("HTTP403");
                JSONArray users = m.getJSONArray("users");
                for (int i = 0; i < users.length(); i++) {
                    JSONObject u = users.getJSONObject(i);
                    if (!u.optString("hash").isEmpty() && !u.optString("salt").isEmpty()) accounts.put(u.getString("username"), new JSONObject().put("salt", u.getString("salt")).put("hash", u.getString("hash")));
                }
                saveMeta();
                return token(m.getString("u"));
            default:
        }
        if (!local && who == null) throw new Fail("NO_TOKEN");
        if (op.equals("changePw")) {
            String u = local ? m.optString("u") : who;
            account(u, m.optString("p"));
            List<String> old = new ArrayList<>();
            for (Iterator<String> i = tokens.keys(); i.hasNext(); ) { String k = i.next(); if (u.equals(tokens.getJSONObject(k).getString("u"))) old.add(k); }
            for (String k : old) tokens.remove(k);
            return token(u);
        }
        if (op.equals("wait")) {
            long until = now + 25000, left;
            while (m.optLong("seen", -1) == seq && server != null && (left = until - System.currentTimeMillis()) > 0) wait(left);
            return seq;
        }
        if (!COLS.contains(c)) throw new Fail("HTTP404");
        String k = c + "/" + id;
        Doc d = docs.get(k);
        switch (op) {
            case "get":
                return new JSONObject().put("v", d == null ? JSONObject.NULL : d.v).put("rev", d == null ? JSONObject.NULL : String.valueOf(d.rev));
            case "since": { // the cut-off is in the asking device's clock
                long ts = m.optLong("ts") > 0 ? m.optLong("ts") + (now - m.optLong("now", now)) : 0;
                JSONArray out = new JSONArray();
                for (Map.Entry<String, Doc> e : docs.entrySet()) if (e.getKey().startsWith(c + "/") && e.getValue().at >= ts) out.put(e.getValue().v);
                return out;
            }
            default:
        }
        if (id.isEmpty() || id.length() > 200) throw new Fail("HTTP400");
        if (!admin && ADMIN_ONLY.contains(c)) return null; // a normal user's copy never overrules the admin
        if (op.equals("put")) {
            if (m.has("rev") && (m.isNull("rev") ? d != null : d == null || !String.valueOf(d.rev).equals(m.getString("rev")))) throw new Fail("FAILED_PRECONDITION");
            Doc n = new Doc(id, m.opt("v") == null ? JSONObject.NULL : m.get("v"), now, bump());
            writeSafe(file(c, id), new JSONObject().put("id", id).put("v", n.v).put("at", n.at).put("rev", n.rev).toString());
            docs.put(k, n);
            changed();
            return null;
        }
        if (op.equals("del")) {
            if (d != null) { file(c, id).delete(); docs.remove(k); bump(); changed(); }
            return null;
        }
        throw new Fail("HTTP400");
    }
    private void changed() { notifyAll(); onChange.run(); }
}
