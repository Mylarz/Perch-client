package com.blossom.client.gui;

import java.util.ArrayDeque;
import static com.blossom.client.HudLayout.*;

// Created with the editor and discarded on exit. No gameplay callbacks.
final class Studio {
    final boolean[] chosen = new boolean[COUNT];
    final int[] sx = new int[COUNT], sy = new int[COUNT];
    private final ArrayDeque<EditState> undo = new ArrayDeque<>(), redo = new ArrayDeque<>();
    private EditState before, spare;
    private int minX, maxX, minY, maxY;
    int guideX = -1, guideY = -1;
    boolean magnets = true, prevent;
    int[] clipboard;
    int slot = 1;

    Studio() { select(0, false); }

    void select(int i, boolean add) {
        if (!add) java.util.Arrays.fill(chosen, false);
        for (int j = 0; j < COUNT; j++)
            if (i == j || group(i) != 0 && group(j) == group(i) && editable(j)) chosen[j] = true;
    }

    int count() {
        int n = 0;
        for (boolean b : chosen) if (b) n++;
        return n;
    }

    boolean fixed() {
        for (int i = 0; i < COUNT; i++) if (chosen[i] && locked(i)) return true;
        return false;
    }

    private EditState captureState() {
        EditState state = spare == null ? new EditState() : spare;
        spare = null;
        state.capture();
        return state;
    }

    void start() { before = captureState(); }

    void commit() {
        if (before == null) return;
        if (before.matches()) {
            spare = before;
        } else {
            if (undo.size() == 32) spare = undo.removeFirst();
            else spare = redo.pollLast();
            undo.addLast(before);
            redo.clear();
        }
        before = null;
    }

    void history(boolean forward) {
        var from = forward ? redo : undo;
        if (from.isEmpty()) return;
        (forward ? undo : redo).addLast(captureState());
        spare = from.removeLast();
        spare.apply();
    }

    void connect() {
        int id = 0;
        if (count() > 1) {
            boolean[] used = new boolean[COUNT + 1];
            for (int i = 0; i < COUNT; i++) if (!chosen[i]) used[group(i)] = true;
            for (int i = 1; i <= COUNT; i++) if (!used[i]) { id = i; break; }
        }
        for (int i = 0; i < COUNT; i++) if (chosen[i]) change(4, i, id);
    }

    void capture(int w, int h) {
        prepare(w, h);
        minX = minY = Integer.MIN_VALUE;
        maxX = maxY = Integer.MAX_VALUE;
        for (int i = 0; i < COUNT; i++) if (chosen[i]) {
            originalSize[i]=percent(i);
            sx[i] = left(i, w);
            sy[i] = top(i, h);
            minX = Math.max(minX, -sx[i]);
            minY = Math.max(minY, -sy[i]);
            maxX = Math.min(maxX, Math.max(0, w - width(i)) - sx[i]);
            maxY = Math.min(maxY, Math.max(0, h - height(i)) - sy[i]);
        }
    }

    private int align(int start, int span, int length, boolean horizontal) {
        int best = 3, line = -1;
        for (int j = -1; j < COUNT; j++) {
            if (j == 0 && (line == 0 || line == length)) break;
            if (j >= 0 && (chosen[j] || !editable(j))) continue;
            int a = j < 0 ? 0 : horizontal ? left(j, length) : top(j, length);
            int b = j < 0 ? length : horizontal ? width(j) : height(j);
            for (int side = 0; side < (j < 0 ? 3 : 5); side++) {
                int target = switch (side) {
                    case 0 -> a;
                    case 1 -> a + b - span;
                    case 2 -> a + b / 2 - span / 2;
                    case 3 -> a - span - 2;
                    default -> a + b + 2;
                };
                if (Math.abs(target - start) < Math.abs(best)) {
                    best = target - start;
                    line = target + (side == 1 || side == 3 ? span : side == 2 ? span / 2 : 0);
                }
            }
        }
        if (horizontal) guideX = line; else guideY = line;
        return line < 0 ? start : start + best;
    }

    void drag(int i, int x, int y, int w, int h, boolean snapTo) {
        guideX = guideY = -1;
        if (snapTo && grid() > 0) {
            x = snap(x);
            y = snap(y);
        } else if (snapTo && magnets) {
            x = align(x, width(i), w, true);
            y = align(y, height(i), h, false);
        }
        int dx = Math.clamp(x - sx[i], minX, maxX);
        int dy = Math.clamp(y - sy[i], minY, maxY);
        if (prevent) {
            for (int a = 0; a < COUNT; a++) if (chosen[a]) {
                int px = sx[a] + dx, py = sy[a] + dy;
                for (int b = 0; b < COUNT; b++) if (!chosen[b] && editable(b)) {
                    int bx = left(b, w), by = top(b, h);
                    if (px < bx + width(b) && py < by + height(b) &&
                        px + width(a) > bx && py + height(a) > by) return;
                }
            }
        }
        for (int a = 0; a < COUNT; a++) if (chosen[a]) move(a, sx[a] + dx, sy[a] + dy, w, h);
    }

    private final int[] originalSize=new int[COUNT];
    void size(int i, int value, int w, int h) {
        for(int j=0;j<COUNT;j++)if(chosen[j]){
            resize(j,value*originalSize[j]/Math.max(1,originalSize[i]));
            move(j,sx[j],sy[j],w,h);
        }
    }

    void distribute(boolean horizontal,int w,int h){
        if(fixed() || count()<3)return;
        start();capture(w,h);
        var order=new java.util.ArrayList<Integer>();
        for(int i=0;i<COUNT;i++)if(chosen[i])order.add(i);
        int[] positions=horizontal?sx:sy;
        order.sort(java.util.Comparator.comparingInt(i->positions[i]));
        int first=positions[order.get(0)],last=positions[order.get(order.size()-1)];
        for(int n=1;n<order.size()-1;n++){
            int i=order.get(n),v=first+Math.round((last-first)*n/(float)(order.size()-1));
            move(i,horizontal?v:sx[i],horizontal?sy[i]:v,w,h);
        }
        commit();
    }

    void preset(int... widgets) {
        for (int i = EXTRA; i < COUNT; i++) {
            if (locked(i) || i == MUSIC) continue;
            boolean wanted = false;
            for (int id : widgets) if (i == id) wanted = true;
            if (enabled(i) != wanted) toggle(i);
            if (wanted && group(i) == 0) reset(i);
        }
    }
}
