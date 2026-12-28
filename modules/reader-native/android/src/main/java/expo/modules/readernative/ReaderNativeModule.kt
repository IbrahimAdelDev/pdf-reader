package expo.modules.readernative

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.nl.translate.TranslateRemoteModel
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.util.Locale
import java.util.concurrent.Executors
import java.util.zip.CRC32

class Say : Record {
  @Field val id: String = ""
  @Field val text: String = ""
  @Field val lang: String = "ar"
  @Field val voice: String? = null
  @Field val rate: Float = 1f
}

private const val SCAN_REQUEST = 48211
private const val GOOGLE_TTS = "com.google.android.tts"

/** نطق النص، وترجمة على الجهاز، ومسح المستندات بالكاميرا. */
class ReaderNativeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val main = Handler(Looper.getMainLooper())
  private val io = Executors.newSingleThreadExecutor()

  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private val waiting = mutableListOf<(TextToSpeech?) -> Unit>()
  private var focus: AudioFocusRequest? = null
  private var scan: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("ReaderNative")
    Events("onTts")

    AsyncFunction("voices") { promise: Promise ->
      withTts { engine ->
        val list = try {
          engine?.voices?.filterNotNull().orEmpty()
        } catch (_: Exception) {
          emptyList<Voice>()
        }
        promise.resolve(list.map {
          mapOf(
            "id" to it.name,
            "lang" to it.locale.toLanguageTag(),
            "quality" to it.quality,
            "network" to it.isNetworkConnectionRequired,
            "missing" to (it.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) == true)
          )
        })
      }
    }

    AsyncFunction("speak") { items: List<Say>, flush: Boolean, promise: Promise ->
      withTts { engine ->
        if (engine == null) {
          promise.reject(CodedException("ERR_TTS", "No speech engine", null))
        } else {
          if (flush) engine.stop()
          requestFocus()
          val voices = try { engine.voices?.filterNotNull().orEmpty() } catch (_: Exception) { emptyList<Voice>() }
          var ok = true
          for (item in items) {
            val voice = item.voice?.let { name -> voices.firstOrNull { it.name == name } }
            if (voice != null) {
              engine.voice = voice
            } else {
              val r = engine.setLanguage(Locale.forLanguageTag(item.lang))
              if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) ok = false
            }
            engine.setSpeechRate(item.rate)
            if (ok) engine.speak(item.text, TextToSpeech.QUEUE_ADD, null, item.id)
          }
          if (ok) promise.resolve(null)
          else promise.reject(CodedException("ERR_LANG", "Language not installed", null))
        }
      }
    }

    AsyncFunction("stop") { promise: Promise ->
      main.post {
        tts?.stop()
        dropFocus()
        promise.resolve(null)
      }
    }

    AsyncFunction("voiceSettings") {
      val a = appContext.throwingActivity
      try {
        a.startActivity(Intent("com.android.settings.TTS_SETTINGS"))
      } catch (_: Exception) {
        a.startActivity(Intent(android.provider.Settings.ACTION_SETTINGS))
      }
      Unit
    }

    AsyncFunction("hasModel") { lang: String, promise: Promise ->
      RemoteModelManager.getInstance()
        .isModelDownloaded(TranslateRemoteModel.Builder(lang).build())
        .addOnSuccessListener { promise.resolve(it) }
        .addOnFailureListener { promise.resolve(false) }
    }

    AsyncFunction("translate") { texts: List<String>, from: String, to: String, promise: Promise ->
      io.execute {
        val t = Translation.getClient(
          TranslatorOptions.Builder().setSourceLanguage(from).setTargetLanguage(to).build()
        )
        try {
          Tasks.await(t.downloadModelIfNeeded(DownloadConditions.Builder().build()))
          promise.resolve(texts.map { Tasks.await(t.translate(it)) })
        } catch (e: Exception) {
          promise.reject(CodedException("ERR_TRANSLATE", e.cause?.message ?: e.message, e))
        } finally {
          t.close()
        }
      }
    }

    AsyncFunction("scan") { limit: Int, promise: Promise ->
      val activity = appContext.throwingActivity
      scan?.resolve(emptyList<String>())
      scan = promise
      val options = GmsDocumentScannerOptions.Builder()
        .setGalleryImportAllowed(true)
        .setPageLimit(limit)
        .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
        .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
        .build()
      GmsDocumentScanning.getClient(options).getStartScanIntent(activity)
        .addOnSuccessListener { sender ->
          try {
            activity.startIntentSenderForResult(sender, SCAN_REQUEST, null, 0, 0, 0)
          } catch (e: Exception) {
            endScan { it.reject(CodedException("ERR_SCAN", e.message, e)) }
          }
        }
        .addOnFailureListener { e -> endScan { it.reject(CodedException("ERR_SCAN", e.message, e)) } }
    }

    OnActivityResult { _, result ->
      if (result.requestCode == SCAN_REQUEST) {
        val pages = if (result.resultCode == Activity.RESULT_OK) {
          GmsDocumentScanningResult.fromActivityResultIntent(result.data)?.pages?.map { it.imageUri.toString() }
        } else null
        endScan { it.resolve(pages ?: emptyList<String>()) }
      }
    }

    AsyncFunction("crc32") { uri: String ->
      val crc = CRC32()
      val buffer = ByteArray(1 shl 16)
      (context.contentResolver.openInputStream(Uri.parse(uri)) ?: throw CodedException("ERR_FILE", "Cannot read file", null)).use { input ->
        while (true) {
          val n = input.read(buffer)
          if (n < 0) break
          crc.update(buffer, 0, n)
        }
      }
      crc.value.toDouble()
    }

    OnDestroy {
      main.post {
        tts?.shutdown()
        tts = null
        ttsReady = false
        dropFocus()
      }
      io.shutdown()
    }
  }

  private fun endScan(f: (Promise) -> Unit) {
    val p = scan ?: return
    scan = null
    f(p)
  }

  /** محرك Google أوضح في العربية من محرك بعض الشركات، لذلك نفضله إن كان مثبتًا. */
  private fun withTts(use: (TextToSpeech?) -> Unit) {
    main.post {
      if (ttsReady) {
        use(tts)
      } else {
        waiting.add(use)
        if (tts == null) start(hasGoogle())
      }
    }
  }

  private fun hasGoogle(): Boolean = try {
    context.packageManager.getPackageInfo(GOOGLE_TTS, 0)
    true
  } catch (_: Exception) {
    false
  }

  private fun start(google: Boolean) {
    val done = TextToSpeech.OnInitListener { status ->
      main.post {
        if (status == TextToSpeech.SUCCESS) {
          setup()
          finishInit(tts)
        } else if (google) {
          tts?.shutdown()
          start(false)
        } else {
          tts?.shutdown()
          tts = null
          finishInit(null)
        }
      }
    }
    tts = if (google) TextToSpeech(context, done, GOOGLE_TTS) else TextToSpeech(context, done)
  }

  private fun finishInit(engine: TextToSpeech?) {
    ttsReady = engine != null
    val list = waiting.toList()
    waiting.clear()
    list.forEach { it(engine) }
  }

  private fun setup() {
    tts?.setAudioAttributes(attributes())
    tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
      override fun onStart(id: String) = emit("start", id)
      override fun onDone(id: String) = emit("done", id)
      override fun onRangeStart(id: String, start: Int, end: Int, frame: Int) = emit("range", id, start, end)
      @Deprecated("Deprecated in Java")
      override fun onError(id: String) = emit("error", id)
      override fun onError(id: String, code: Int) = emit("error", id, code, 0)
    })
  }

  private fun emit(type: String, id: String, start: Int = 0, end: Int = 0) {
    sendEvent("onTts", mapOf("type" to type, "id" to id, "start" to start, "end" to end))
  }

  private fun attributes() = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_MEDIA)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  private fun requestFocus() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || focus != null) return
    val manager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
      .setAudioAttributes(attributes())
      .setOnAudioFocusChangeListener({ change ->
        // مكالمة أو تطبيق صوت آخر: توقف مؤقت
        if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
          tts?.stop()
          dropFocus()
          emit("interrupted", "")
        }
      }, main)
      .build()
    focus = request
    manager.requestAudioFocus(request)
  }

  private fun dropFocus() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val request = focus ?: return
    focus = null
    (context.getSystemService(Context.AUDIO_SERVICE) as AudioManager).abandonAudioFocusRequest(request)
  }
}
