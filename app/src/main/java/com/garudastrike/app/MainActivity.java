package com.garudastrike.app;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.net.Inet4Address;
import java.net.NetworkInterface;
import java.util.Collections;

public class MainActivity extends Activity {
    private WebView web;
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().getDecorView().setSystemUiVisibility(5894|1024|512|4096);
        startService(new Intent(this, LanHostService.class));
        web = new WebView(this); setContentView(web);
        WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setDatabaseEnabled(true);s.setMediaPlaybackRequiresUserGesture(false);s.setAllowFileAccess(true);s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient(){@Override public void onPageFinished(WebView v,String url){String ip=wifiIp();String js="(function(){var u=document.getElementById('netUrl');if(u)u.value='ws://127.0.0.1:8787';var h=document.getElementById('netHelp');if(h)h.textContent='JIKA HP INI MENJADI HOST: ws://"+ip+":8787 · Bagikan alamat tersebut dan kode room kepada pemain lain di Wi-Fi yang sama.';})();";v.evaluateJavascript(js,null);}});
        web.loadUrl("file:///android_asset/index.html");
    }
    private String wifiIp(){try{for(NetworkInterface n:Collections.list(NetworkInterface.getNetworkInterfaces()))for(java.net.InetAddress a:Collections.list(n.getInetAddresses()))if(!a.isLoopbackAddress()&&a instanceof Inet4Address){String x=a.getHostAddress();if(x.startsWith("192.168.")||x.startsWith("10.")||x.startsWith("172."))return x;}}catch(Exception ignored){}return "IP-HP-HOST";}
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onDestroy(){if(web!=null)web.destroy();super.onDestroy();}
}
