package com.ccsd.stock;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.util.Log;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/** The parts that only exist on the phone: speech, reading paper, barcodes, and being the link hub. */
@RunWith(AndroidJUnit4.class)
public class OnDeviceTest {

    private final Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();

    private float[] wav(String name) throws Exception {
        try (InputStream in = InstrumentationRegistry.getInstrumentation().getContext().getAssets().open(name)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
            byte[] d = o.toByteArray();
            float[] a = new float[(d.length - 44) / 2];
            for (int i = 0; i < a.length; i++) a[i] = (short) ((d[44 + 2 * i] & 255) | (d[45 + 2 * i] << 8)) / 32768f;
            return a;
        }
    }
    private static String plain(String s) { return s.replaceAll("[\\u064b-\\u0652.؟،]", "").replaceAll("[أإآ]", "ا").replaceAll("\\s+", " ").trim(); }

    @Test
    public void speech() throws Exception {
        Speech s = new Speech(app);
        String[] want = {"الف ومئتان وخمسون", "ثلاثمئة وخمسة وسبعون", "اربعة الاف وخمسمائة"};
        for (int i = 0; i < want.length; i++) {
            float[] a = wav("n" + (i + 1) + ".wav");
            long t = System.currentTimeMillis();
            JSONArray r = s.readings(a, 0, a.length);
            Log.i("CCSD-TEST", "heard " + r + " in " + (System.currentTimeMillis() - t) + " ms");
            assertEquals(want[i], plain(r.getString(0)));
        }
        s.release();
    }

    private static byte[] jpeg(Bitmap b) { ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.JPEG, 90, o); return o.toByteArray(); }

    @Test
    public void paper() throws Exception {
        Bitmap b = Bitmap.createBitmap(1600, 900, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        c.drawColor(Color.WHITE);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setTextSize(40);
        String[][] rows = {{"Description", "Unrestricted"}, {"SAFIA 330 ML", "1,250"}, {"SAFIA 600ML", "980"}, {"Sprite 300ml", "3,004"}};
        for (int y = 0; y < rows.length; y++) { c.drawText(rows[y][0], 100, 150 + y * 110, p); c.drawText(rows[y][1], 900, 150 + y * 110, p); }
        List<String> words = new ArrayList<>();
        JSONArray a = Vision.read(jpeg(b));
        for (int i = 0; i < a.length(); i++) words.add(a.getJSONObject(i).getString("t"));
        Log.i("CCSD-TEST", "read " + words);
        for (String w : new String[]{"SAFIA", "1,250", "980", "3,004", "Sprite", "300ml"}) assertTrue(w + " in " + words, words.contains(w));
    }

    @Test
    public void barcode() throws Exception {
        String code = "6281001234567".substring(0, 12);
        int sum = 0;
        for (int i = 0; i < 12; i++) sum += (code.charAt(i) - '0') * (i % 2 == 0 ? 1 : 3);
        code += (10 - sum % 10) % 10;
        String[] l = {"0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"}, parity = {"LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"};
        StringBuilder s = new StringBuilder("101");
        for (int i = 1; i < 13; i++) {
            String d = l[code.charAt(i) - '0'], r = d.replace('0', 'x').replace('1', '0').replace('x', '1');
            s.append(i > 6 ? r : parity[code.charAt(0) - '0'].charAt(i - 1) == 'L' ? d : new StringBuilder(r).reverse());
            if (i == 6) s.append("01010");
        }
        s.append("101");
        Bitmap b = Bitmap.createBitmap(900, 500, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        c.drawColor(Color.WHITE);
        Paint p = new Paint();
        for (int i = 0; i < s.length(); i++) if (s.charAt(i) == '1') c.drawRect(150 + i * 6, 100, 156 + i * 6, 400, p);
        assertEquals(code, Vision.codes(jpeg(b)).getString(0));
    }

    /** Runs the hub for cocacola-sd/test/hub-client.js, which talks to it from outside the phone. */
    @Test
    public void hub() throws Exception {
        if (!"1".equals(InstrumentationRegistry.getArguments().getString("hub"))) return;
        Hub h = Hub.get(app);
        h.start();
        local(h, new JSONObject().put("op", "signUp").put("u", "boss").put("p", "pass1234"));
        local(h, new JSONObject().put("op", "put").put("c", "users").put("id", "boss").put("v", new JSONObject().put("username", "boss").put("role", "admin")));
        Log.i("CCSD-TEST", "LINK " + ((JSONObject) h.info()).getJSONObject("link"));
        String done = "";
        boolean unlinked = false;
        for (int i = 0; i < 90 && !done.contains("finished"); i++) {
            Thread.sleep(1000);
            done = h.answer(new JSONObject().put("op", "get").put("c", "days").put("id", "done").put("now", System.currentTimeMillis()), true);
            String cut = h.answer(new JSONObject().put("op", "get").put("c", "days").put("id", "cut").put("now", System.currentTimeMillis()), true);
            if (!unlinked && cut.contains("p2")) { unlinked = true; local(h, new JSONObject().put("op", "unlink").put("i", "p2")); }
            if (i == 3) local(h, new JSONObject().put("op", "put").put("c", "days").put("id", "fromPhone").put("v", new JSONObject().put("n", 7)));
        }
        h.stop();
        assertTrue("the other device did not finish: " + done, done.contains("finished"));
    }
    private static void local(Hub h, JSONObject m) throws Exception { String a = h.answer(m.put("now", System.currentTimeMillis()), true); assertTrue(a, !new JSONObject(a).has("err")); }
}
