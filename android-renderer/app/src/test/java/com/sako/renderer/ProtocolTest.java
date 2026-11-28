package com.sako.renderer;
import org.junit.Test;
import static org.junit.Assert.*;
public class ProtocolTest {
 @Test public void ids(){assertTrue(Protocol.validId("00000000-0000-4000-8000-000000000001"));assertFalse(Protocol.validId("../file"));assertFalse(Protocol.validId(null));}
 @Test public void keyDerivation()throws Exception{assertEquals("64",Integer.toString(Protocol.agentKey("test").length()));assertEquals(Protocol.agentKey("test"),Protocol.agentKey("test"));assertNotEquals(Protocol.agentKey("test"),Protocol.agentKey("other"));}
 @Test public void artifactNames(){assertArrayEquals(new String[]{"narration.mp3"},Protocol.files("audio"));assertEquals(3,Protocol.files("videos").length);assertThrows(IllegalArgumentException.class,()->Protocol.files("../"));}
}
