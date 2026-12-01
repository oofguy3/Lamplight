package io.github.oofguy3.lamplight.openwith;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.util.List;

/**
 * The copies OpenWith makes, offered read-only to the app they are handed to (that app gets a grant
 * for its one file; nothing here is exported). Each lives in a folder of its own under the cache, so
 * it keeps its own name, and a copy older than a day is swept away the next time a file comes in.
 */
public class Files extends ContentProvider {
    static final String AUTHORITY = "io.github.oofguy3.lamplight.openwith.files";
    static final long KEEP_MS = 24L * 60 * 60 * 1000;

    static Uri uriFor(File f) {
        return new Uri.Builder().scheme("content").authority(AUTHORITY)
            .appendPath(f.getParentFile().getName()).appendPath(f.getName()).build();
    }

    /* the copies older than a day, folder and all */
    static void sweep(File root) {
        File[] dirs = root.listFiles();
        if (dirs == null) return;
        long now = System.currentTimeMillis();
        for (File d : dirs) {
            if (now - d.lastModified() < KEEP_MS) continue;
            File[] in = d.listFiles();
            if (in != null) for (File f : in) f.delete();
            d.delete();
        }
    }

    File fileFor(Uri uri) throws FileNotFoundException {
        List<String> p = uri.getPathSegments();
        if (p == null || p.size() != 2) throw new FileNotFoundException(String.valueOf(uri));
        try {
            File root = new File(getContext().getCacheDir(), "open").getCanonicalFile();
            File f = new File(new File(root, p.get(0)), p.get(1)).getCanonicalFile();
            /* only a copy in its own folder under the cache: no ../ out of it */
            if (!root.equals(f.getParentFile().getParentFile()) || !f.isFile()) throw new FileNotFoundException(String.valueOf(uri));
            return f;
        } catch (FileNotFoundException e) {
            throw e;
        } catch (Exception e) {
            throw new FileNotFoundException(String.valueOf(uri));
        }
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sortOrder) {
        File f;
        try {
            f = fileFor(uri);
        } catch (FileNotFoundException e) {
            return null;
        }
        String[] cols = projection != null ? projection : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        MatrixCursor c = new MatrixCursor(cols, 1);
        Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) row[i] = f.getName();
            else if (OpenableColumns.SIZE.equals(cols[i])) row[i] = f.length();
        }
        c.addRow(row);
        return c;
    }

    @Override
    public String getType(Uri uri) {
        String name = uri.getLastPathSegment();
        return OpenWith.typeFor(name == null ? "" : name, null);
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (mode != null && !"r".equals(mode)) throw new FileNotFoundException("read only");
        return ParcelFileDescriptor.open(fileFor(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException("read only");
    }

    @Override
    public int delete(Uri uri, String selection, String[] args) {
        throw new UnsupportedOperationException("read only");
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] args) {
        throw new UnsupportedOperationException("read only");
    }
}
