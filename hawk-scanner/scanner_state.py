#!/usr/bin/env python3
"""
Scanner State Manager - Singleton thread-safe para controlar el estado del scanner.
Permite implementar el botón STOP de manera graceful.
"""
import threading
from enum import Enum
from typing import Optional, Dict, Any


class ScanStatus(Enum):
    IDLE = "idle"
    RUNNING = "running"
    STOPPING = "stopping"
    STOPPED = "stopped"
    COMPLETED = "completed"
    ERROR = "error"


class ScannerState:
    """Singleton thread-safe para gestionar el estado del scanner."""
    
    _instance = None
    _lock = threading.Lock()
    
    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
                    cls._instance._initialized = False
        return cls._instance
    
    def __init__(self):
        if self._initialized:
            return
        
        self._initialized = True
        self._status = ScanStatus.IDLE
        self._scan_id: Optional[str] = None
        self._stop_requested = False
        self._current_source: Optional[str] = None
        self._progress: Dict[str, Any] = {}
        self._state_lock = threading.RLock()
    
    # ==================== Status Management ====================
    
    @property
    def status(self) -> ScanStatus:
        with self._state_lock:
            return self._status
    
    @property
    def status_str(self) -> str:
        return self.status.value
    
    def is_running(self) -> bool:
        with self._state_lock:
            return self._status == ScanStatus.RUNNING
    
    def is_stopping(self) -> bool:
        with self._state_lock:
            return self._status == ScanStatus.STOPPING
    
    def is_idle(self) -> bool:
        with self._state_lock:
            return self._status == ScanStatus.IDLE
    
    # ==================== State Transitions ====================
    
    def start_scan(self, scan_id: str, sources: list = None):
        """Inicia un nuevo scan."""
        with self._state_lock:
            self._status = ScanStatus.RUNNING
            self._scan_id = scan_id
            self._stop_requested = False
            self._current_source = None
            self._progress = {
                'sources': sources or [],
                'completed_sources': [],
                'current_source_index': 0,
                'total_sources': len(sources) if sources else 0,
                'findings_count': 0
            }
    
    def request_stop(self) -> bool:
        """Solicita detener el scan en progreso."""
        with self._state_lock:
            if self._status == ScanStatus.RUNNING:
                self._status = ScanStatus.STOPPING
                self._stop_requested = True
                return True
            return False
    
    def mark_stopped(self):
        """Marca el scan como detenido por el usuario."""
        with self._state_lock:
            self._status = ScanStatus.STOPPED
    
    def mark_completed(self):
        """Marca el scan como completado exitosamente."""
        with self._state_lock:
            self._status = ScanStatus.COMPLETED
    
    def mark_error(self):
        """Marca el scan con error."""
        with self._state_lock:
            self._status = ScanStatus.ERROR
    
    def reset(self):
        """Resetea el estado a IDLE."""
        with self._state_lock:
            self._status = ScanStatus.IDLE
            self._scan_id = None
            self._stop_requested = False
            self._current_source = None
            self._progress = {}
    
    def set_idle(self):
        """Alias de reset()."""
        self.reset()
    
    # ==================== Stop Request ====================
    
    def is_stop_requested(self) -> bool:
        """Verifica si se solicitó detener el scan."""
        with self._state_lock:
            return self._stop_requested
    
    def check_stop(self) -> bool:
        """
        Chequea si se solicitó stop. Útil para llamar dentro de loops.
        Retorna True si se debe detener.
        """
        return self.is_stop_requested()
    
    # ==================== Progress Tracking ====================
    
    def set_current_source(self, source: str):
        """Establece el source actual siendo escaneado."""
        with self._state_lock:
            self._current_source = source
    
    def get_current_source(self) -> Optional[str]:
        with self._state_lock:
            return self._current_source
    
    def complete_source(self, source: str, findings: int = 0):
        """Marca un source como completado."""
        with self._state_lock:
            if source not in self._progress['completed_sources']:
                self._progress['completed_sources'].append(source)
                self._progress['current_source_index'] += 1
                self._progress['findings_count'] += findings
    
    def get_progress(self) -> Dict[str, Any]:
        """Retorna el progreso actual del scan."""
        with self._state_lock:
            return dict(self._progress)
    
    # ==================== Serialization ====================
    
    def to_dict(self) -> Dict[str, Any]:
        """Serializa el estado a dict para la API."""
        with self._state_lock:
            return {
                'status': self._status.value,
                'scan_id': self._scan_id,
                'stop_requested': self._stop_requested,
                'current_source': self._current_source,
                'progress': dict(self._progress)
            }


# Instancia global
scanner_state = ScannerState()


# Helper para decorar funciones que deben chequear stop
def check_stop_on_each_iteration(iterable, context=""):
    """
    Wrapper para iterables que chequea stop en cada iteración.
    Uso: for item in check_stop_on_each_iteration(items, "source_name"):
    """
    for item in iterable:
        if scanner_state.is_stop_requested():
            print(f"🛑 Stop requested during {context}, aborting...")
            break
        yield item
