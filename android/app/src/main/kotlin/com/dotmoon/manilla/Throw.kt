package com.dotmoon.manilla

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.DataInputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.math.BigInteger
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.file.Files as Nio
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.security.AlgorithmParameters
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.concurrent.thread

/**
 * Throw: flick something off the screen and it lands on your computer, or the other way around. It goes straight there over your own Wi-Fi.
 * The computer always calls and the phone answers, only while Manilla is open. Both have to know each other first: they show the same three
 * folders, and you say so on both. From then on everything between them is locked with a key only those two have. The computer's side is src/throw.rs.
 */
class Throw(private val file: File, private val downloads: () -> File, private val look: (String) -> JSONObject?, private val wear: (String, JSONObject) -> Unit, private val trash: (List<File>) -> Unit, private val tell: (JSONObject) -> Unit) {
    /** The folder you are looking at. What comes lands there. */
    @Volatile var here = ""
    @Volatile private var meeting = false
    @Volatile private var line: Line? = null
    private val next = AtomicLong()
    private val known: JSONObject = try { JSONObject(file.readText()) } catch (_: IOException) { JSONObject() } catch (_: JSONException) { JSONObject() }
    private val friends: JSONObject = known.optJSONObject("friends") ?: JSONObject().also { known.put("friends", it) }
    private val me: String = known.optString("me").ifEmpty { text(ByteArray(16).also(RANDOM::nextBytes)).also { known.put("me", it); save() } }
    private fun save() { val new = File(file.path + ".new"); new.writeText(known.toString()); new.renameTo(file) }

    @Synchronized fun state(): JSONObject {
        val line = line
        return JSONObject().put("known", friends.length() > 0).put("near", line?.sure == true).put("see", if (line != null && !line.sure) JSONArray(line.see.map { it.toInt() and 255 }) else JSONObject.NULL).put("said", line?.mine == true)
    }
    private fun news() = tell(state().put("do", "line"))

    // ---- being found
    private var door: ServerSocket? = null
    private var ear: DatagramSocket? = null
    private val wanted get() = meeting || synchronized(this) { friends.length() > 0 }
    val busy get() = line?.let { it.catch != null || it.jobs.get() > 0 } == true

    /** Only what is joined to this phone by you: Wi-Fi, a hotspot, a cable, or a private network between your things. Never through the mobile network. */
    private fun close(who: InetAddress?, here: InetAddress?): Boolean {
        if (who == null) return false
        if (who.isLoopbackAddress) return true
        val way = here?.takeIf { !it.isAnyLocalAddress }?.let { NetworkInterface.getByInetAddress(it) }
        if (way != null) return !mobile(way) && (who.isSiteLocalAddress || who.isLinkLocalAddress || way.name.startsWith("tun"))
        return ways().any { (_, one) -> val bits = one.networkPrefixLength.toInt(); same(who.address, one.address.address, bits) }
    }
    private fun same(a: ByteArray, b: ByteArray, bits: Int) = a.size == b.size && BigInteger(1, a).xor(BigInteger(1, b)).shiftRight(a.size * 8 - bits).signum() == 0
    private fun mobile(way: NetworkInterface) = listOf("rmnet", "ccmni", "pdp", "wwan", "clat", "v4-", "ppp").any(way.name::startsWith)
    private fun ways() = try { NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp && !it.isLoopback && !mobile(it) }.flatMap { way -> way.interfaceAddresses.filter { it.address is java.net.Inet4Address }.map { way.name to it } } } catch (_: IOException) { listOf() }
    /** Where a computer finds this phone when it has to be told. */
    fun address(): String? = ways().sortedBy { (name, _) -> listOf("wlan", "rndis", "usb", "ncm", "ap", "tun").indexOfFirst(name::startsWith).let { if (it < 0) 9 else it } }.firstOrNull()?.second?.address?.hostAddress
    @Synchronized fun open(port: Int = PORT): Int {
        door?.let { return it.localPort }
        val door = try { ServerSocket().apply { reuseAddress = true; bind(InetSocketAddress(port)) } } catch (_: IOException) { return 0 }
        this.door = door
        thread(name = "throw", isDaemon = true) {
            val guests = AtomicInteger()
            while (true) {
                val socket = try { door.accept() } catch (_: IOException) { break }
                if (!wanted || !close(socket.inetAddress, socket.localAddress) || guests.get() > 3) { socket.close(); continue }
                guests.incrementAndGet()
                thread(isDaemon = true) { try { serve(socket) } catch (_: IOException) {} catch (_: GeneralSecurityException) {} catch (_: JSONException) {} finally { guests.decrementAndGet(); try { socket.close() } catch (_: IOException) {} } }
            }
        }
        val ear = try { DatagramSocket(null as java.net.SocketAddress?).apply { reuseAddress = true; bind(InetSocketAddress(door.localPort)) } } catch (_: IOException) { null }
        this.ear = ear
        if (ear != null) thread(isDaemon = true) {
            val said = DatagramPacket(ByteArray(64), 64)
            while (!ear.isClosed) try {
                said.length = 64; ear.receive(said)
                if (wanted && close(said.address, null) && ASK.contentEquals(said.data.copyOf(said.length))) ear.send(DatagramPacket(ANSWER, ANSWER.size, said.socketAddress))
            } catch (_: IOException) {}
        }
        return door.localPort
    }
    @Synchronized fun shut() { try { door?.close() } catch (_: IOException) {}; ear?.close(); door = null; ear = null; line?.end() }

    // ---- what the page can ask for
    fun meet(on: Boolean): JSONObject { meeting = on; if (!on) line?.takeIf { !it.sure }?.end(); return state() }
    /** Whether the three folders are the same on both. */
    fun same(yes: Boolean) {
        val line = line?.takeIf { !it.sure } ?: return
        line.say(JSONObject().put("do", if (yes) "yes" else "no"))
        if (yes) { line.mine = true; agree(line) } else thread(isDaemon = true) { Thread.sleep(200); line.end() }
        news()
    }
    @Synchronized private fun agree(line: Line) {
        if (line.sure || !line.mine || !line.theirs) return
        line.sure = true; meeting = false
        friends.put(line.id, text(line.keep)); save()
    }
    fun throwTo(files: List<File>, spot: Any?): Long {
        val line = line?.takeIf { it.sure } ?: throw Problem(AWAY)
        val list = JSONArray(); val from = mutableListOf<File>()
        val left = ArrayDeque(files.map { it to it.name })
        while (left.isNotEmpty()) {
            val (file, name) = left.removeFirst()
            // Links are left out, so nothing from somewhere else goes along.
            if ('/' in name && Nio.isSymbolicLink(file.toPath())) continue
            val dir = file.isDirectory
            if (!dir && !file.isFile) { if (!Files.there(file)) throw Problem(Files.GONE); continue }
            if (from.size == MOST) throw Problem("That is too much for one throw.")
            if (dir) file.listFiles()?.forEach { left += it to "$name/${it.name}" }
            list.put(JSONObject().put("path", name).put("dir", dir).put("size", if (dir) 0 else file.length()).put("time", file.lastModified() / 1000).apply { if (dir) look(file.path)?.let { put("look", it) } })
            from += file
        }
        if (from.isEmpty()) throw Problem(Files.GONE)
        val id = next.incrementAndGet()
        line.jobs.incrementAndGet(); line.out.put(Job(id, list, from, spot ?: JSONObject.NULL))
        return id
    }
    fun back(id: Long) { (line?.takeIf { it.sure } ?: throw Problem(AWAY)).say(JSONObject().put("do", "back").put("id", id)) }
    fun forget() { synchronized(this) { friends.keys().asSequence().toList().forEach(friends::remove); save() }; line?.end(); news() }

    // ---- one line to one computer
    private class Job(val id: Long, val list: JSONArray, val from: List<File>, val spot: Any)
    private inner class Line(val socket: Socket, val id: String, val see: ByteArray, val keep: ByteArray, @Volatile var sure: Boolean) {
        @Volatile var mine = false
        @Volatile var theirs = false
        @Volatile var catch: Catch? = null
        val jobs = AtomicInteger()
        val out = LinkedBlockingQueue<Any>()
        val caught = HashMap<Long, List<File>>()
        fun say(what: JSONObject) { out.put(what) }
        fun end() { out.put(Unit); try { socket.close() } catch (_: IOException) {} }
    }

    private fun serve(socket: Socket) {
        socket.tcpNoDelay = true; socket.soTimeout = 5000
        val from = DataInputStream(socket.getInputStream().buffered(1 shl 16)); val to = socket.getOutputStream()
        val keys = greet(from, to) ?: return
        val mouth = Mouth(to, keys("phone")); val ear = Ear(from, keys("computer"))
        val hello = ear.words()
        val meet = meeting
        mouth.say(JSONObject().put("id", me).put("meet", meet))
        val id = hello.optString("id").takeIf { it.length in 1..63 } ?: return
        val key = synchronized(this) { friends.optString(id) }.takeIf { it.isNotEmpty() }?.let(::bytes)
        val proof = ear.words().optString("proof").takeIf { it.isNotEmpty() && it != "null" }?.let { try { bytes(it) } catch (_: IllegalArgumentException) { null } }
        mouth.say(JSONObject().put("proof", key?.let { text(mac(it, "phone".toByteArray(), keys.all)) } ?: JSONObject.NULL))
        val sure = key != null && proof != null && MessageDigest.isEqual(mac(key, "computer".toByteArray(), keys.all), proof)
        if (!sure && !(meet && hello.optBoolean("meet"))) return
        val line = Line(socket, id, keys("see").copyOf(3), keys("keep"), sure)
        synchronized(this) {
            // A computer we know takes the place of the last one. Somebody new has to wait for a free moment.
            val old = this.line
            if (old != null && !sure) return
            this.line = line; old?.end()
        }
        socket.soTimeout = PATIENCE
        thread(isDaemon = true) { try { speak(line, mouth) } catch (_: IOException) {} catch (_: GeneralSecurityException) {} finally { line.end() } }
        news()
        try { listen(line, ear) } finally {
            line.catch?.let { it.drop(); line.catch = null; tell(JSONObject().put("do", "lost").put("id", it.id).put("why", LOST)) }
            line.end()
            synchronized(this) { if (this.line === line) this.line = null }
            news()
        }
    }

    /** Says everything that has to be said, and between two pieces of a file also something short. */
    private fun speak(line: Line, mouth: Mouth) {
        val waiting = ArrayDeque<Job>()
        val piece = ByteArray(PIECE)
        while (true) {
            /** False when it is over. */
            fun hear(next: Any?): Boolean { when (next) { null -> {} is JSONObject -> mouth.say(next); is Job -> waiting += next; else -> return false }; return true }
            if (waiting.isEmpty()) { val next = line.out.poll(4, TimeUnit.SECONDS); if (!hear(next ?: JSONObject().put("do", "here"))) return; continue }
            val job = waiting.removeFirst()
            mouth.say(JSONObject().put("do", "throw").put("id", job.id).put("list", job.list).put("spot", job.spot))
            val whole = (0 until job.list.length()).sumOf { job.list.getJSONObject(it).getLong("size") }
            var gone = 0L; var told = 0L
            try {
                for ((i, file) in job.from.withIndex()) {
                    var left = job.list.getJSONObject(i).getLong("size")
                    if (left > 0) DataInputStream(try { file.inputStream() } catch (e: IOException) { throw Changed(e) }).use { from ->
                        while (left > 0) {
                            while (line.out.peek() != null) if (!hear(line.out.poll())) return
                            val n = minOf(left, PIECE.toLong()).toInt()
                            try { from.readFully(piece, 0, n) } catch (e: IOException) { throw Changed(e) }
                            mouth.send(1, piece, n); left -= n; gone += n
                            if (System.nanoTime() - told > 80_000_000) { told = System.nanoTime(); tell(JSONObject().put("do", "far").put("id", job.id).put("far", gone.toDouble() / whole)) }
                        }
                    }
                }
            } catch (_: Changed) { mouth.say(JSONObject().put("do", "stop").put("id", job.id)); tell(JSONObject().put("do", "missed").put("id", job.id).put("why", Files.FAILED)) } finally { line.jobs.decrementAndGet() }
        }
    }
    /** It changed while it was being thrown, or it is gone. */
    private class Changed(why: Throwable) : Exception(why)

    private fun listen(line: Line, ear: Ear) {
        var told = 0L; var lost = false
        fun miss(id: Long, why: String) { lost = true; line.catch?.drop(); line.catch = null; line.say(JSONObject().put("do", "missed").put("id", id).put("why", why)); tell(JSONObject().put("do", "lost").put("id", id).put("why", why)) }
        ear.most = LONG
        while (true) {
            val (kind, bytes) = ear.hear()
            if (kind == 1) {
                val catch = line.catch ?: if (lost) continue else return
                try { catch.piece(bytes) } catch (e: IOException) { miss(catch.id, if (catch.to.usableSpace < 1 shl 20) "The disk is full." else Files.FAILED); continue }
                if (System.nanoTime() - told > 80_000_000) { told = System.nanoTime(); tell(JSONObject().put("do", "nearer").put("id", catch.id).put("far", catch.got.toDouble() / maxOf(1, catch.whole))) }
            } else {
                val said = JSONObject(bytes.decodeToString()); val id = said.optLong("id")
                when (said.optString("do")) {
                    "yes" -> if (!line.sure) { line.theirs = true; agree(line); news() }
                    "no" -> return
                    "throw" -> if (line.sure && line.catch == null) {
                        lost = false
                        val to = File(here).takeIf { here.startsWith("/") && it.isDirectory } ?: downloads().also { it.mkdirs() }
                        val list = said.getJSONArray("list"); val all = (0 until list.length()).map { list.getJSONObject(it) }; val tops = all.filter { '/' !in it.getString("path") }
                        try {
                            line.catch = Catch(id, all, to)
                            tell(JSONObject().put("do", "coming").put("id", id).put("n", tops.size).put("to", to.path).put("spot", said.opt("spot")).put("things", JSONArray(tops.take(6).map { JSONObject().put("name", it.getString("path")).put("dir", it.optBoolean("dir")).putOpt("look", it.optJSONObject("look")).put("full", true) })))
                        } catch (e: Problem) { miss(id, e.text) } catch (_: IOException) { miss(id, Files.FAILED) }
                    }
                    "stop" -> line.catch?.takeIf { it.id == id }?.let { it.drop(); line.catch = null; tell(JSONObject().put("do", "lost").put("id", id).put("why", LOST)) }
                    "caught" -> tell(JSONObject().put("do", "there").put("id", id))
                    "missed" -> tell(JSONObject().put("do", "missed").put("id", id).put("why", said.optString("why", Files.FAILED)))
                    "returned" -> {}
                    // They want it back.
                    "back" -> if (line.sure) line.caught.remove(id)?.let { files -> val ok = try { trash(files.filter(Files::there)); true } catch (_: Problem) { false }; line.say(JSONObject().put("do", "returned").put("id", id).put("ok", ok)); tell(JSONObject().put("do", "returned")) }
                }
            }
            val done = line.catch?.takeIf { it.whole() } ?: continue
            line.catch = null
            try {
                val all = done.land(); done.drop()
                done.looks.forEach { (path, look) -> wear(path, look) }
                line.caught[done.id] = all.map { it.first }
                line.say(JSONObject().put("do", "caught").put("id", done.id))
                tell(JSONObject().put("do", "caught").put("id", done.id).put("things", JSONArray(all.map { (file, look) -> JSONObject().put("path", file.path).put("name", file.name).put("dir", file.isDirectory).putOpt("look", look) })))
            } catch (e: Problem) { miss(done.id, e.text) } catch (_: IOException) { miss(done.id, Files.FAILED) } finally { done.drop() }
        }
    }

    /** Something that is coming. It is put together in a hidden folder, and only gets its real name once all of it is there. */
    class Catch(val id: Long, private val list: List<JSONObject>, val to: File) {
        private val room = File(to, ".manilla-" + ByteArray(6).also(RANDOM::nextBytes).joinToString("") { "%02x".format(it) })
        private val places = mutableListOf<File>()
        /** What the folders wore over there, deep inside too. */
        val looks = mutableListOf<Pair<String, JSONObject>>()
        private var at = 0
        private var out: RandomAccessFile? = null
        private var left = 0L
        var got = 0L; private set
        val whole = list.sumOf { it.optLong("size").also { n -> if (n < 0) throw IOException("size") } }

        init {
            if (list.isEmpty() || list.size > MOST) throw IOException("nothing")
            if (whole > to.usableSpace) throw Problem("The disk is full.")
            if (!room.mkdir()) throw Problem(if (to.canWrite()) Files.FAILED else "You’re not allowed in there.")
            try {
                // Where every folder went, by what it was called over there.
                val folders = HashMap<String, File>(); val taken = HashSet<String>()
                for (one in list) {
                    val path = one.getString("path"); val above = path.substringBeforeLast('/', ""); val dir = one.optBoolean("dir")
                    val home = if ('/' !in path) room else folders[above] ?: throw IOException("a folder is missing")
                    val name = safe(path.substringAfterLast('/')) ?: throw Problem("That name doesn’t work.")
                    val place = generateSequence(File(home, name) to 2) { (_, n) -> File(home, "$n $name") to n + 1 }.map { it.first }.first { taken.add(it.path.lowercase()) }
                    if (dir) { if (!place.mkdir()) throw IOException(place.path); folders[path] = place }
                    places += place
                }
                next()
            } catch (e: Exception) { drop(); throw e }
        }
        private fun next() {
            while (at < list.size) {
                if (!list[at].optBoolean("dir")) {
                    if (!places[at].createNewFile()) throw IOException(places[at].path)
                    left = list[at].optLong("size")
                    if (left > 0) { out = RandomAccessFile(places[at], "rw"); return }
                }
                at++
            }
        }
        fun piece(bytes: ByteArray) {
            val out = out ?: throw IOException("too much")
            if (bytes.size > left) throw IOException("too much")
            out.write(bytes); left -= bytes.size; got += bytes.size
            if (left > 0) return
            out.close(); this.out = null
            places[at].setLastModified(list[at].optLong("time") * 1000); at++
            next()
        }
        fun whole() = at == list.size
        fun drop() { try { out?.close() } catch (_: IOException) {}; out = null; Files.erase(room) }
        /** Now it gets its name. Never one that is already there. */
        fun land(): List<Pair<File, JSONObject?>> {
            val out = mutableListOf<Pair<File, JSONObject?>>(); val homes = HashMap<String, String>()
            for ((i, one) in list.withIndex()) if ('/' !in one.getString("path")) {
                val new = Files.free(to, places[i].name, one.optBoolean("dir"))
                try { Files.carry(places[i], new) } catch (e: Exception) { out.forEach { Files.erase(it.first) }; throw e }
                out += new to one.optJSONObject("look"); homes[places[i].name] = new.path
            }
            for ((i, one) in list.withIndex()) one.optJSONObject("look")?.let { val deep = places[i].path.removePrefix(room.path + "/"); looks += homes[deep.substringBefore('/')] + deep.substring(deep.substringBefore('/').length) to it }
            return out
        }
    }

    // ---- the lock
    /** One direction of the line. Every piece has its own number, so none can be left out, repeated or swapped. */
    private class Lock(key: ByteArray, private val how: Int) {
        private val key = SecretKeySpec(key, "AES"); private var n = 0L
        fun turn(): Cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(how, key, GCMParameterSpec(128, ByteBuffer.allocate(12).putInt(0).putLong(n++).array())) }
    }
    private class Mouth(private val to: OutputStream, key: ByteArray) {
        private val lock = Lock(key, Cipher.ENCRYPT_MODE)
        /** `kind` is 0 for words and 1 for a piece of a file. */
        fun send(kind: Int, bytes: ByteArray, n: Int = bytes.size) {
            val plain = ByteArray(n + 1); plain[0] = kind.toByte(); bytes.copyInto(plain, 1, 0, n)
            val shut = lock.turn().doFinal(plain)
            to.write(ByteBuffer.allocate(4 + shut.size).putInt(shut.size).put(shut).array())
        }
        fun say(what: JSONObject) = send(0, what.toString().toByteArray())
    }
    private class Ear(private val from: DataInputStream, key: ByteArray) {
        private val lock = Lock(key, Cipher.DECRYPT_MODE); var most = 4096
        fun hear(): Pair<Int, ByteArray> {
            val n = from.readInt()
            if (n !in 17..most) throw IOException("too long")
            val plain = lock.turn().doFinal(ByteArray(n).also(from::readFully))
            return plain[0].toInt() to plain.copyOfRange(1, plain.size)
        }
        fun words(): JSONObject { val (kind, bytes) = hear(); if (kind != 0) throw IOException("not words"); return JSONObject(bytes.decodeToString()) }
    }
    private class Keys(val all: ByteArray, private val root: ByteArray) { operator fun invoke(what: String) = mac(root, what.toByteArray(), byteArrayOf(1)) }

    /** Both make a new secret for every line. The computer first says which one it is going to show, so nobody in between can look for one that fits. */
    private fun greet(from: InputStream, to: OutputStream): Keys? {
        val read = DataInputStream(from)
        if (!ByteArray(HELLO.size).also(read::readFully).contentEquals(HELLO)) return null
        val promise = ByteArray(32).also(read::readFully)
        val own = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        val shown = (own.public as ECPublicKey).w.let { byteArrayOf(4) + fixed(it.affineX) + fixed(it.affineY) }
        to.write(shown); to.flush()
        val theirs = ByteArray(65).also(read::readFully)
        if (theirs[0] != 4.toByte() || !sum(theirs).contentEquals(promise)) return null
        val point = ECPoint(BigInteger(1, theirs.copyOfRange(1, 33)), BigInteger(1, theirs.copyOfRange(33, 65)))
        val curve = AlgorithmParameters.getInstance("EC").apply { init(ECGenParameterSpec("secp256r1")) }.getParameterSpec(ECParameterSpec::class.java)
        if (!on(point, curve)) return null
        val both = KeyAgreement.getInstance("ECDH").apply { init(own.private); doPhase(KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(point, curve)), true) }.generateSecret()
        val all = sum(HELLO, promise, shown, theirs)
        return Keys(all, mac(all, both))
    }
    /** Whether it really is a point of the curve. Anything else could give our secret away. */
    private fun on(point: ECPoint, curve: ECParameterSpec): Boolean {
        val p = (curve.curve.field as java.security.spec.ECFieldFp).p; val (x, y) = point.affineX to point.affineY
        return x < p && y < p && y.multiply(y).mod(p) == x.multiply(x).add(curve.curve.a).multiply(x).add(curve.curve.b).mod(p)
    }

    companion object {
        const val PORT = 47653
        private const val AWAY = "Your computer isn’t here right now."
        private const val LOST = "It got lost on the way."
        private const val PIECE = 256 * 1024
        private const val LONG = 16 shl 20
        private const val MOST = 50_000
        private const val PATIENCE = 15_000
        private val HELLO = "MNLT1".toByteArray()
        private val ASK = "manilla throw 1?".toByteArray()
        private val ANSWER = "manilla throw 1!".toByteArray()
        private val RANDOM = SecureRandom()
        private fun mac(key: ByteArray, vararg parts: ByteArray): ByteArray = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); parts.forEach(::update); doFinal() }
        private fun sum(vararg parts: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").run { parts.forEach(::update); digest() }
        private fun text(bytes: ByteArray): String = Base64.getEncoder().encodeToString(bytes)
        private fun bytes(text: String): ByteArray = Base64.getDecoder().decode(text)
        private fun fixed(n: BigInteger): ByteArray { val raw = n.toByteArray(); return if (raw.size >= 32) raw.copyOfRange(raw.size - 32, raw.size) else ByteArray(32 - raw.size) + raw }
        /** A name that works here too, whatever it was called over there. */
        fun safe(name: String): String? {
            val clean = name.map { if (it < ' ' || it in "/\\:*?\"<>|") '_' else it }.joinToString("").trim().trimEnd('.', ' ')
            return clean.takeIf { it.isNotEmpty() && it.toByteArray().size <= 250 }
        }
    }
}
