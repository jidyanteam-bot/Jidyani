package com.ccsd.stock;

import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** The phone's side of the direct link (see desktop-ccsd/link.js). Messages are sealed with AES-256-GCM. */
final class Link {

    private static final int FIND_PORT = 47800;
    private static final byte[] ASK = "ask".getBytes(StandardCharsets.US_ASCII);
    private static final SecureRandom RANDOM = new SecureRandom();
    private static volatile String lastId = "", lastHost = "";

    private Link() { }

    private static final class Refused extends Exception { }

    /** Sends one question to the PC; the answer is JSON text, with "err" when there is none. */
    static String ask(String config, String text) {
        try {
            JSONObject c = new JSONObject(config);
            String id = c.getString("id");
            int port = c.getInt("port");
            SecretKeySpec key = new SecretKeySpec(Base64.decode(c.getString("key"), Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP), "AES");
            Set<String> hosts = new LinkedHashSet<>();
            if (lastId.equals(id)) hosts.add(lastHost);
            JSONArray a = c.getJSONArray("hosts");
            for (int i = 0; i < a.length(); i++) hosts.add(a.getString(i) + ":" + port);
            boolean refused = false;
            for (String h : hosts) {
                try { return go(id, h, key, text); } catch (Refused e) { refused = true; } catch (Exception ignored) { /* try the next address */ }
            }
            String found = find(id);
            if (found != null) {
                try { return go(id, found, key, text); } catch (Refused e) { refused = true; } catch (Exception ignored) { /* reported below */ }
            }
            return refused ? "{\"err\":\"LINK_KEY\"}" : "{\"err\":\"OFFLINE\"}";
        } catch (Exception e) {
            return "{\"err\":\"OFFLINE\"}";
        }
    }

    private static String go(String id, String host, SecretKeySpec key, String text) throws Exception {
        if (!isPrivate(InetAddress.getByName(host.substring(0, host.lastIndexOf(':'))).getAddress())) throw new IOException("address");
        byte[] iv = new byte[12];
        RANDOM.nextBytes(iv);
        Cipher enc = Cipher.getInstance("AES/GCM/NoPadding");
        enc.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, iv));
        enc.updateAAD(ASK);
        byte[] sealed = enc.doFinal(text.getBytes(StandardCharsets.UTF_8));

        HttpURLConnection http = (HttpURLConnection) new URL("http://" + host + "/ccsd").openConnection(Proxy.NO_PROXY);
        try {
            http.setConnectTimeout(3000);
            http.setReadTimeout(45000);
            http.setRequestMethod("POST");
            http.setInstanceFollowRedirects(false);
            http.setDoOutput(true);
            http.setFixedLengthStreamingMode(iv.length + sealed.length);
            try (OutputStream o = http.getOutputStream()) { o.write(iv); o.write(sealed); }
            int status = http.getResponseCode();
            if (status == 403) throw new Refused();
            if (status != 200) throw new IOException("HTTP " + status);
            byte[] r;
            try (InputStream in = http.getInputStream()) { r = readAll(in); }
            Cipher dec = Cipher.getInstance("AES/GCM/NoPadding");
            dec.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, r, 0, 12));
            dec.updateAAD(iv);
            String out = new String(dec.doFinal(r, 12, r.length - 12), StandardCharsets.UTF_8);
            lastHost = host;
            lastId = id;
            return out;
        } finally {
            http.disconnect();
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
        return o.toByteArray();
    }

    /** Home and office networks, plus 100.64/10 which private VPNs use. */
    private static boolean isPrivate(byte[] p) {
        if (p.length != 4) return false;
        int a = p[0] & 255, b = p[1] & 255;
        return a == 10 || a == 127 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b < 32) || (a == 169 && b == 254) || (a == 100 && b >= 64 && b < 128);
    }

    /** The PC's address changes when the router restarts: ask the whole network where this link is now. */
    private static String find(String id) {
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            s.setSoTimeout(1500);
            byte[] q = ("CCSD?" + id).getBytes(StandardCharsets.US_ASCII);
            Set<InetAddress> to = new LinkedHashSet<>();
            to.add(InetAddress.getByAddress(new byte[]{-1, -1, -1, -1}));
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (n.isUp() && !n.isLoopback()) for (InterfaceAddress i : n.getInterfaceAddresses()) if (i.getBroadcast() != null) to.add(i.getBroadcast());
            }
            for (InetAddress t : to) {
                try { s.send(new DatagramPacket(q, q.length, t, FIND_PORT)); } catch (IOException ignored) { /* this network does not allow it */ }
            }
            byte[] b = new byte[200];
            long end = System.currentTimeMillis() + 1500;
            while (System.currentTimeMillis() < end) {
                DatagramPacket p = new DatagramPacket(b, b.length);
                s.receive(p);
                String r = new String(Arrays.copyOf(b, p.getLength()), StandardCharsets.US_ASCII), want = "CCSD!" + id + ":";
                if (r.startsWith(want) && isPrivate(p.getAddress().getAddress())) return p.getAddress().getHostAddress() + ":" + Integer.parseInt(r.substring(want.length()));
            }
        } catch (Exception ignored) { /* nobody answered */ }
        return null;
    }
}
