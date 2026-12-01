package io.github.oofguy3.lamplight.openwith;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * "Open with" → Lamplight. The file is copied into this app's cache (a Google Doc that Drive exports
 * as a PDF can take a moment to arrive) and the copy is handed to the installed Lamplight web app
 * through its share target, the way the share sheet would: the same app, the same library, the same
 * reading positions. There is no screen; a toast says what is happening.
 */
public class OpenWith extends Activity {
    static final String SITE = "https://oofguy3.github.io/Lamplight/";

    /* the types Lamplight reads, by extension: what a file is named after when its name has none */
    static final String[][] TYPES = {
        { "pdf", "application/pdf" },
        { "epub", "application/epub+zip" },
        { "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
        { "md", "text/markdown" },
        { "markdown", "text/markdown" },
        { "html", "text/html" },
        { "htm", "text/html" },
        { "txt", "text/plain" },
        { "text", "text/plain" }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Intent in = getIntent();
        Uri src = in != null ? in.getData() : null;
        if (src == null && in != null && Intent.ACTION_SEND.equals(in.getAction())) src = in.getParcelableExtra(Intent.EXTRA_STREAM);
        if (src == null) {
            openSite();
            finish();
            return;
        }
        final Uri from = src;
        final String given = in.getType() != null ? in.getType() : getContentResolver().getType(from);
        toast(say("Opening in Lamplight…", "Openen in Lamplight…"));
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    String type = typeFor(nameOf(from), given);
                    String name = withExt(nameOf(from), type);
                    final File copy = copy(from, name);
                    final String t = type, n = name;
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            hand(copy, n, t);
                            finish();
                        }
                    });
                } catch (final Exception e) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            toast(say("Couldn't open this file in Lamplight.", "Kon dit bestand niet openen in Lamplight."));
                            finish();
                        }
                    });
                }
            }
        }).start();
    }

    /* the copy, to the installed web app's share target */
    void hand(File copy, String name, String type) {
        PackageManager pm = getPackageManager();
        Intent probe = new Intent(Intent.ACTION_SEND).setType(type);
        List<ResolveInfo> all = pm.queryIntentActivities(probe, 0);
        ResolveInfo best = null;
        for (ResolveInfo ri : all) {
            ActivityInfo ai = ri.activityInfo;
            if (ai == null || getPackageName().equals(ai.packageName)) continue;
            if (!isLamplight(pm, ai)) continue;
            /* Chrome's installed web app (a WebAPK) first, should another app carry the name too */
            if (best == null || ai.packageName.startsWith("org.chromium.webapk")) best = ri;
        }
        if (best == null) {
            toast(say("Install Lamplight from Chrome first (⋮ → Install app or Add to Home screen), then open the file again.",
                      "Installeer Lamplight eerst vanuit Chrome (⋮ → App installeren of Toevoegen aan startscherm) en open het bestand dan opnieuw."));
            openSite();
            return;
        }
        Uri uri = Files.uriFor(copy);
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setClassName(best.activityInfo.packageName, best.activityInfo.name);
        send.setType(type);
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.setClipData(ClipData.newRawUri(name, uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(send);
        } catch (Exception e) {
            toast(say("Couldn't reach Lamplight.", "Kon Lamplight niet bereiken."));
        }
    }

    /* the web app Chrome installed from Lamplight's site: its start address names the site; failing
       that, an app called Lamplight that takes the file */
    boolean isLamplight(PackageManager pm, ActivityInfo ai) {
        try {
            ApplicationInfo app = pm.getApplicationInfo(ai.packageName, PackageManager.GET_META_DATA);
            Bundle md = app.metaData;
            if (md != null) {
                for (String k : md.keySet()) {
                    Object v = md.get(k);
                    if (v instanceof String && ((String) v).contains("oofguy3.github.io/Lamplight")) return true;
                }
            }
            CharSequence label = app.loadLabel(pm);
            return label != null && label.toString().trim().equalsIgnoreCase("Lamplight");
        } catch (Exception e) {
            return false;
        }
    }

    String nameOf(Uri uri) {
        String name = null;
        if (ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) {
            Cursor c = null;
            try {
                c = getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null);
                if (c != null && c.moveToFirst() && !c.isNull(0)) name = c.getString(0);
            } catch (Exception e) {
                name = null;
            } finally {
                if (c != null) c.close();
            }
        }
        if (name == null || name.trim().isEmpty()) name = uri.getLastPathSegment();
        if (name == null || name.trim().isEmpty()) name = "Document";
        /* a name is a name, never a path */
        name = name.replace('/', '_').replace('\\', '_').trim();
        if (name.startsWith(".")) name = "_" + name;
        return name;
    }

    static String extOf(String name) {
        int i = name.lastIndexOf('.');
        return i > 0 && i < name.length() - 1 ? name.substring(i + 1).toLowerCase(Locale.ROOT) : "";
    }

    /* the type Lamplight's share target takes: the one given, when it is one of them, else the extension's */
    static String typeFor(String name, String given) {
        String g = given == null ? "" : given.split(";")[0].trim().toLowerCase(Locale.ROOT);
        if ("text/x-markdown".equals(g)) g = "text/markdown";
        for (String[] t : TYPES) if (t[1].equals(g)) return g;
        String ext = extOf(name);
        for (String[] t : TYPES) if (t[0].equals(ext)) return t[1];
        return g.startsWith("text/") ? "text/plain" : "application/pdf";
    }

    /* a Google Doc exported by Drive comes as "Dead Air": named after its type, since Lamplight reads the
       extension to know the format */
    static String withExt(String name, String type) {
        String ext = extOf(name);
        for (String[] t : TYPES) if (t[0].equals(ext) && t[1].equals(type)) return name;
        for (String[] t : TYPES) if (t[1].equals(type)) return name + "." + t[0];
        return name;
    }

    File copy(Uri from, String name) throws Exception {
        File root = new File(getCacheDir(), "open");
        Files.sweep(root);
        File dir = new File(root, UUID.randomUUID().toString());
        if (!dir.mkdirs()) throw new Exception("no room");
        File out = new File(dir, name);
        InputStream is = getContentResolver().openInputStream(from);
        if (is == null) throw new Exception("unreadable");
        OutputStream os = new FileOutputStream(out);
        try {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
        } finally {
            try { is.close(); } catch (Exception e) { /* nothing to do */ }
            os.close();
        }
        return out;
    }

    void openSite() {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(SITE)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception e) {
            /* no browser at all: nothing more to do */
        }
    }

    String say(String en, String nl) {
        return "nl".equals(Locale.getDefault().getLanguage()) ? nl : en;
    }

    void toast(String msg) {
        Toast.makeText(getApplicationContext(), msg, Toast.LENGTH_LONG).show();
    }
}
