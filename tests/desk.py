"""A desktop for the test on Linux. It shows what is on it with the icons folders wear, and takes what you drop on it."""
import sys
import gi
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, GdkPixbuf, Gio, GLib, Gtk

desk = Gio.File.new_for_path(sys.argv[1])
style = Gtk.CssProvider()
style.load_from_data(b"window { background: #3b5568; } label { color: #fff; font: 15px sans-serif; }")
Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), style, 900)
window = Gtk.Window(title="Desk", default_width=1280, default_height=800, type_hint=Gdk.WindowTypeHint.DESKTOP)
right = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=16, margin=24, halign=Gtk.Align.END)
window.add(right)
shown = None


def look():
    global shown
    all = sorted((i.get_name(), i.get_attribute_string("metadata::custom-icon"), i.get_icon()) for i in desk.enumerate_children("standard::name,standard::icon,metadata::custom-icon", 0, None))
    if str(all) == shown:
        return True
    shown = str(all)
    for child in right.get_children():
        right.remove(child)
    for name, own, usual in all:
        picture = Gtk.Image.new_from_pixbuf(GdkPixbuf.Pixbuf.new_from_file_at_size(Gio.File.new_for_uri(own).get_path(), 96, 96)) if own else Gtk.Image(gicon=usual, pixel_size=96)
        one = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        one.add(picture)
        one.add(Gtk.Label(label=name))
        right.add(one)
    right.show_all()
    return True


def drop(widget, context, x, y, data, info, time):
    for uri in data.get_uris():
        thing = Gio.File.new_for_uri(uri)
        thing.move(desk.get_child(thing.get_basename()), Gio.FileCopyFlags.NONE, None, None)
    Gtk.drag_finish(context, True, False, time)


window.drag_dest_set(Gtk.DestDefaults.ALL, [Gtk.TargetEntry.new("text/uri-list", 0, 0)], Gdk.DragAction.MOVE)
window.connect("drag-data-received", drop)
window.connect("destroy", Gtk.main_quit)
GLib.timeout_add(150, look)
window.show_all()
Gtk.main()
