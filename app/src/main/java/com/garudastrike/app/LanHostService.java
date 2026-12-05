package com.garudastrike.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;
import org.java_websocket.WebSocket;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.server.WebSocketServer;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.InetSocketAddress;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

public class LanHostService extends Service {
    public static final int PORT = 8787;
    private RoomServer server;
    @Override public void onCreate() {
        super.onCreate();
        startForeground(77, makeNotification());
        try { server = new RoomServer(); server.start(); } catch (Exception e) { android.util.Log.e("GarudaLAN", "Server start failed", e); }
    }
    private Notification makeNotification() {
        String channel = "garuda_lan_host";
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel c = new NotificationChannel(channel, "Garuda Strike LAN", NotificationManager.IMPORTANCE_LOW);
            ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(c);
        }
        if (Build.VERSION.SDK_INT >= 26) return new Notification.Builder(this, channel).setContentTitle("Garuda Strike").setContentText("Layanan COOP Wi-Fi aktif · port 8787").setSmallIcon(android.R.drawable.stat_sys_upload_done).build();
        return new Notification.Builder(this).setContentTitle("Garuda Strike").setContentText("Layanan COOP Wi-Fi aktif · port 8787").setSmallIcon(android.R.drawable.stat_sys_upload_done).build();
    }
    @Override public int onStartCommand(Intent i, int f, int id) { return START_STICKY; }
    @Override public void onDestroy() { if (server != null) try { server.stop(500); } catch (Exception ignored) {} super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }

    static class Player { String id,name,callsign,team; boolean host,ready; WebSocket ws; Player(String i,String n,String c,boolean h,WebSocket w){id=i;name=n;callsign=c;host=h;ready=h;ws=w;team=h?"force":"rebel";} JSONObject json(){JSONObject o=new JSONObject();try{o.put("id",id);o.put("name",name);o.put("callsign",callsign);o.put("host",host);o.put("ready",ready);o.put("team",team);}catch(Exception ignored){}return o;} }
    static class Room { String code,mode="ffa",team="vs",hostId; boolean started=false; LinkedHashMap<String,Player> players=new LinkedHashMap<>(); }
    static class Peer { String room,id; }
    static class RoomServer extends WebSocketServer {
        final Map<String,Room> rooms=new ConcurrentHashMap<>(); final Map<WebSocket,Peer> peers=new ConcurrentHashMap<>(); final SecureRandom random=new SecureRandom();
        RoomServer(){super(new InetSocketAddress("0.0.0.0",PORT));setReuseAddr(true);}
        String safe(Object v,String fallback,int max){String s=v==null?fallback:String.valueOf(v);s=s.replaceAll("[<>\\p{Cntrl}]","").trim();if(s.isEmpty())s=fallback;return s.substring(0,Math.min(max,s.length()));}
        String pid(){byte[] b=new byte[5];random.nextBytes(b);StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(Locale.US,"%02X",x));return s.toString();}
        void send(WebSocket w,JSONObject o){if(w!=null&&w.isOpen())w.send(o.toString());}
        JSONObject packet(String type){JSONObject o=new JSONObject();try{o.put("type",type);}catch(Exception ignored){}return o;}
        JSONObject view(Room r){JSONObject o=packet("room");JSONObject d=new JSONObject();JSONArray a=new JSONArray();for(Player p:r.players.values())a.put(p.json());try{d.put("code",r.code);d.put("mode",r.mode);d.put("team",r.team);d.put("started",r.started);d.put("players",a);o.put("room",d);}catch(Exception ignored){}return o;}
        void broadcast(Room r,JSONObject o,WebSocket except){for(Player p:r.players.values())if(p.ws!=except)send(p.ws,o);}
        void update(Room r){broadcast(r,view(r),null);}
        void fail(WebSocket w,String msg){JSONObject o=packet("error");try{o.put("code","request_failed");o.put("message",msg);}catch(Exception ignored){}send(w,o);}
        void detach(WebSocket w){Peer p=peers.remove(w);if(p==null||p.room==null)return;Room r=rooms.get(p.room);if(r==null)return;r.players.remove(p.id);JSONObject left=packet("player-left");try{left.put("id",p.id);}catch(Exception ignored){}broadcast(r,left,null);if(r.players.isEmpty()){rooms.remove(r.code);return;}if(p.id.equals(r.hostId)){Player n=r.players.values().iterator().next();n.host=true;r.hostId=n.id;JSONObject h=packet("host-changed");try{h.put("id",n.id);}catch(Exception ignored){}broadcast(r,h,null);}update(r);}
        @Override public void onOpen(WebSocket w,ClientHandshake h){peers.put(w,new Peer());}
        @Override public void onClose(WebSocket w,int c,String reason,boolean remote){detach(w);}
        @Override public void onError(WebSocket w,Exception e){if(w!=null)detach(w);}
        @Override public void onStart(){android.util.Log.i("GarudaLAN","Listening on 0.0.0.0:8787");}
        @Override public void onMessage(WebSocket w,String raw){try{
            JSONObject m=new JSONObject(raw);String type=m.optString("type","");Peer peer=peers.get(w);if(peer==null)return;
            if(type.equals("create")){
                if(peer.room!=null)detach(w);Room r=new Room();do{r.code="GS-"+(1000+random.nextInt(9000));}while(rooms.containsKey(r.code));r.mode=m.optString("mode","ffa");if(!Arrays.asList("ffa","tdm","ctf","maze").contains(r.mode))r.mode="ffa";r.team=m.optString("team","vs").equals("same")?"same":"vs";
                String id=pid();Player p=new Player(id,safe(m.opt("name"),"GARUDA",16),safe(m.opt("callsign"),"PHOENIX",12),true,w);r.hostId=id;r.players.put(id,p);rooms.put(r.code,r);peer.room=r.code;peer.id=id;
                JSONObject out=packet("created");out.put("id",id);out.put("code",r.code);out.put("room",view(r).getJSONObject("room"));send(w,out);update(r);return;
            }
            if(type.equals("join")){
                if(peer.room!=null)detach(w);String code=safe(m.opt("code"),"",16).toUpperCase(Locale.ROOT);Room r=rooms.get(code);if(r==null){fail(w,"Room tidak ditemukan. Periksa IP host dan kode room.");return;}if(r.started){fail(w,"Pertandingan sudah dimulai.");return;}if(r.players.size()>=8){fail(w,"Room penuh (maksimal 8 pemain).");return;}
                String id=pid();Player p=new Player(id,safe(m.opt("name"),"PEMAIN",16),safe(m.opt("callsign"),"PLAYER",12),false,w);int forceCount=0;for(Player player:r.players.values())if("force".equals(player.team))forceCount++;int rebelCount=r.players.size()-forceCount;p.team=forceCount<=rebelCount?"force":"rebel";r.players.put(id,p);peer.room=r.code;peer.id=id;JSONObject out=packet("joined");out.put("id",id);out.put("code",r.code);out.put("room",view(r).getJSONObject("room"));send(w,out);update(r);return;
            }
            if(peer.room==null){fail(w,"Buat atau gabung room terlebih dahulu.");return;}Room r=rooms.get(peer.room);if(r==null)return;Player p=r.players.get(peer.id);if(p==null)return;
            if(type.equals("leave")){detach(w);return;}
            if(type.equals("profile")&&!r.started){p.name=safe(m.opt("name"),p.name,16);p.callsign=safe(m.opt("callsign"),p.callsign,12);update(r);return;}
            if(type.equals("ready")&&!p.host&&!r.started){p.ready=m.optBoolean("ready");update(r);return;}
            if((type.equals("mode")||type.equals("start"))&&p.host&&!r.started){String mode=m.optString("mode",r.mode);if(!Arrays.asList("ffa","tdm").contains(mode))mode="ffa";if(type.equals("start")){if(r.players.size()<2){fail(w,"Minimal dua pemain diperlukan untuk memulai match.");return;}for(Player player:r.players.values())if(!player.host&&!player.ready){fail(w,"Semua pemain harus siap sebelum match dimulai.");return;}}r.mode=mode;r.team="vs";if(type.equals("start")){r.started=true;JSONObject st=packet("start");st.put("mode",r.mode);st.put("team",r.team);broadcast(r,st,null);}else{JSONObject md=packet("mode");md.put("mode",r.mode);md.put("team",r.team);broadcast(r,md,null);}update(r);return;}
            if(type.equals("state")&&r.started){JSONObject st=m.optJSONObject("state");if(st==null)return;JSONObject out=packet("player-state");out.put("id",p.id);out.put("state",st);broadcast(r,out,w);return;}
            if(Arrays.asList("shot","hit","melee").contains(type)&&r.started){JSONObject out=packet(type);out.put("id",p.id);if(type.equals("shot")&&m.optJSONObject("shot")!=null)out.put("shot",m.getJSONObject("shot"));if(type.equals("hit")||type.equals("melee")){String target=m.optString("target","");if(!r.players.containsKey(target)||target.equals(p.id))return;out.put("target",target);out.put("damage",Math.max(0,Math.min(200,m.optInt("damage",0))));out.put("head",m.optBoolean("head"));}broadcast(r,out,w);return;}
            if(type.equals("game-event")&&r.started){String ev=m.optString("event","");if(Arrays.asList("death","respawn","score","objective","match-end").contains(ev)){JSONObject out=packet("game-event");out.put("id",p.id);out.put("event",ev);out.put("data",m.optJSONObject("data")!=null?m.getJSONObject("data"):new JSONObject());broadcast(r,out,w);}}
        }catch(Exception e){fail(w,"Format pesan tidak valid.");}}
    }
}
