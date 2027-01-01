package com.ccsd.stock;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

/** Reads printed reports and barcodes on the phone itself. Both models are inside the app. */
final class Vision {

    private static TextRecognizer text;
    private static BarcodeScanner codes;

    private Vision() { }

    private static InputImage image(byte[] jpeg) {
        Bitmap b = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length);
        if (b == null) throw new IllegalArgumentException("image");
        return InputImage.fromBitmap(b, 0);
    }
    /** Every word with its place on the paper; the page rebuilds the table from the places. */
    static synchronized JSONArray read(byte[] jpeg) throws Exception {
        if (text == null) text = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        Text t = Tasks.await(text.process(image(jpeg)));
        JSONArray out = new JSONArray();
        for (Text.TextBlock b : t.getTextBlocks()) for (Text.Line l : b.getLines()) for (Text.Element e : l.getElements()) {
            Rect r = e.getBoundingBox();
            if (r != null) out.put(new JSONObject().put("t", e.getText()).put("x", r.left).put("y", r.top).put("w", r.width()).put("h", r.height()).put("a", Math.round(l.getAngle() * 10) / 10.0));
        }
        return out;
    }
    static synchronized JSONArray codes(byte[] jpeg) throws Exception {
        if (codes == null) codes = BarcodeScanning.getClient();
        JSONArray out = new JSONArray();
        for (Barcode b : Tasks.await(codes.process(image(jpeg)))) if (b.getRawValue() != null) out.put(b.getRawValue());
        return out;
    }
}
